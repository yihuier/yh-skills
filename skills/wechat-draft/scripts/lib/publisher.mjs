import path from 'node:path'

const WECHAT_API_BASE = 'https://api.weixin.qq.com'
const TOKEN_RETRY_ERRCODES = new Set([40001, 40014, 42001])

export class WeChatApiError extends Error {
  constructor(message, { errcode, errmsg, hint, status, payload } = {}) {
    super(message)
    this.name = 'WeChatApiError'
    this.errcode = errcode
    this.errmsg = errmsg
    this.hint = hint
    this.status = status
    this.payload = payload
  }
}

export function extractWhitelistIp(errmsg) {
  const match = String(errmsg || '').match(/invalid ip\s+([0-9a-fA-F.:]+)/i)
  return match?.[1] || null
}

export function buildWechatErrorHint(errcode, errmsg) {
  if (errcode === 40164) {
    const ip = extractWhitelistIp(errmsg)
    if (ip) {
      return `当前出口 IP (${ip}) 不在公众号白名单中。请登录微信公众平台 -> 设置与开发 -> 基本配置 -> IP白名单，添加 ${ip} 后重试。`
    }
    return '当前出口 IP 不在公众号 IP 白名单中。请登录微信公众平台 -> 设置与开发 -> 基本配置 -> IP白名单，添加报错中的 IP 后重试。'
  }
  if (errcode === 40001 || errcode === 40125) {
    return '请检查 WECHAT_APPID 和 WECHAT_APPSECRET 是否正确且未重置。'
  }
  if (errcode === 45009) {
    return '微信公众号接口当日调用次数已达上限，请次日再试。'
  }
  if (errcode === 40007) {
    return '无效的 media_id（封面图或草稿 ID 不存在），请重新上传封面或核对 media_id。'
  }
  if (errcode === 45003) {
    return '文章标题超过微信公众号限制（最多 64 字节/约 32~64 字符），请缩短标题。'
  }
  if (errcode === 45004) {
    return '文章摘要超过微信公众号限制（最多 120 字），请缩短摘要。'
  }
  return null
}

function guessMimeType(filename) {
  const ext = path.extname(String(filename || '')).toLowerCase()
  switch (ext) {
    case '.png':
      return 'image/png'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.bmp':
      return 'image/bmp'
    case '.jpg':
    case '.jpeg':
    default:
      return 'image/jpeg'
  }
}

async function fetchJson(url, options = {}, { fetchImpl = fetch, timeoutMs = 30000 } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, {
      ...options,
      signal: controller.signal,
    })
    const text = await res.text()
    let data
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      throw new WeChatApiError(`Unexpected non-JSON response (HTTP ${res.status})`, {
        status: res.status,
        payload: text.slice(0, 300),
      })
    }
    return { status: res.status, ok: res.ok, data }
  } catch (err) {
    if (err instanceof WeChatApiError) throw err
    if (err?.name === 'AbortError') {
      throw new WeChatApiError(`Request timed out after ${timeoutMs}ms: ${url}`)
    }
    throw new WeChatApiError(`Network error calling ${url}: ${err?.message || err}`)
  } finally {
    clearTimeout(timer)
  }
}

export function createRelayPublisher(config, { fetchImpl = fetch } = {}) {
  if (!config.relayUrl || !config.relayToken) {
    throw new Error(
      'Relay mode requires WECHAT_RELAY_URL and WECHAT_RELAY_TOKEN.',
    )
  }

  const baseUrl = config.relayUrl.replace(/\/+$/, '')

  async function request(method, endpoint, body, { auth = true } = {}) {
    const headers = {}
    if (auth) {
      headers.Authorization = `Bearer ${config.relayToken}`
    }
    let payload
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json; charset=utf-8'
      payload = JSON.stringify(body)
    }

    const { status, ok, data } = await fetchJson(
      `${baseUrl}${endpoint}`,
      { method, headers, body: payload },
      { fetchImpl },
    )

    if (!ok || data?.ok === false) {
      const errcode = data?.errcode
      const errmsg = data?.errmsg || data?.error || `HTTP ${status}`
      const hint = data?.hint || buildWechatErrorHint(errcode, errmsg)
      throw new WeChatApiError(
        `Relay ${method} ${endpoint} failed: ${errmsg}${hint ? ` (${hint})` : ''}`,
        { errcode, errmsg, hint, status, payload: data },
      )
    }

    return data
  }

  return {
    mode: 'relay',
    async health() {
      return request('GET', '/health', undefined, { auth: false })
    },
    async uploadInlineImage(buffer, filename = 'image.jpg') {
      const res = await request('POST', '/media/uploadimg', {
        image_base64: buffer.toString('base64'),
        filename,
      })
      return { url: res.url }
    },
    async uploadCoverImage(buffer, filename = 'cover.jpg') {
      const res = await request('POST', '/material/image', {
        image_base64: buffer.toString('base64'),
        filename,
      })
      return { media_id: res.media_id, url: res.url }
    },
    async createDraft(article) {
      const body = {
        title: article.title,
        content_html: article.contentHtml,
        author: article.author || '',
        digest: article.digest || '',
        content_source_url: article.contentSourceUrl || '',
        need_open_comment: Number(article.needOpenComment || 0),
        only_fans_can_comment: Number(article.onlyFansCanComment || 0),
      }
      if (article.coverBuffer) {
        body.cover_image_base64 = article.coverBuffer.toString('base64')
        body.cover_filename = article.coverFilename || 'cover.jpg'
      } else if (article.thumbMediaId) {
        body.thumb_media_id = article.thumbMediaId
      }
      const res = await request('POST', '/draft', body)
      return { media_id: res.media_id }
    },
    async updateDraft(mediaId, article, index = 0) {
      const body = {
        media_id: mediaId,
        index,
        title: article.title,
        content_html: article.contentHtml,
        author: article.author || '',
        digest: article.digest || '',
        content_source_url: article.contentSourceUrl || '',
        need_open_comment: Number(article.needOpenComment || 0),
        only_fans_can_comment: Number(article.onlyFansCanComment || 0),
      }
      if (article.coverBuffer) {
        body.cover_image_base64 = article.coverBuffer.toString('base64')
        body.cover_filename = article.coverFilename || 'cover.jpg'
      } else if (article.thumbMediaId) {
        body.thumb_media_id = article.thumbMediaId
      }
      const res = await request('POST', '/draft/update', body)
      return { media_id: res.media_id || mediaId }
    },
    async listDrafts({ offset = 0, count = 20, noContent = 1 } = {}) {
      return request('POST', '/draft/list', {
        offset,
        count,
        no_content: noContent,
      })
    },
    async getDraft(mediaId) {
      return request('POST', '/draft/get', { media_id: mediaId })
    },
    async listMaterials({ type = 'image', offset = 0, count = 20 } = {}) {
      return request('POST', '/material/list', { type, offset, count })
    },
  }
}

export function createDirectPublisher(config, { fetchImpl = fetch } = {}) {
  if (!config.appId || !config.appSecret) {
    throw new Error(
      'Direct mode requires WECHAT_APPID and WECHAT_APPSECRET.',
    )
  }

  let cachedToken = ''
  let refreshAt = 0

  async function getAccessToken(forceRefresh = false) {
    const now = Date.now()
    if (!forceRefresh && cachedToken && now < refreshAt) {
      return cachedToken
    }

    const { status, ok, data } = await fetchJson(
      `${WECHAT_API_BASE}/cgi-bin/stable_token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({
          grant_type: 'client_credential',
          appid: config.appId,
          secret: config.appSecret,
          force_refresh: Boolean(forceRefresh),
        }),
      },
      { fetchImpl },
    )

    if (data?.errcode && Number(data.errcode) !== 0) {
      const code = Number(data.errcode)
      const hint = buildWechatErrorHint(code, data.errmsg)
      throw new WeChatApiError(
        `WeChat stable_token failed (${code}): ${data.errmsg}${hint ? `\n${hint}` : ''}`,
        { errcode: code, errmsg: data.errmsg, hint, status, payload: data },
      )
    }
    if (!ok) {
      throw new WeChatApiError(`WeChat stable_token HTTP error (${status})`, {
        status,
        payload: data,
      })
    }
    if (!data?.access_token) {
      throw new WeChatApiError('WeChat stable_token response missing access_token', {
        status,
        payload: data,
      })
    }

    cachedToken = data.access_token
    const expiresInSec = Number(data.expires_in) || 7200
    refreshAt = Date.now() + Math.max(expiresInSec - 300, 60) * 1000
    return cachedToken
  }

  async function callWithToken(makeRequest) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const token = await getAccessToken(attempt > 0)
      const { status, ok, data } = await makeRequest(token)
      if (
        attempt === 0 &&
        data?.errcode &&
        TOKEN_RETRY_ERRCODES.has(Number(data.errcode))
      ) {
        continue
      }
      if (data?.errcode && Number(data.errcode) !== 0) {
        const code = Number(data.errcode)
        const hint = buildWechatErrorHint(code, data.errmsg)
        throw new WeChatApiError(
          `WeChat API failed (${code}): ${data.errmsg}${hint ? `\n${hint}` : ''}`,
          { errcode: code, errmsg: data.errmsg, hint, status, payload: data },
        )
      }
      if (!ok) {
        throw new WeChatApiError(`WeChat API HTTP error (${status})`, {
          status,
          payload: data,
        })
      }
      return data
    }
    throw new WeChatApiError('WeChat API call failed after token refresh retry.')
  }

  async function postJson(endpoint, body) {
    return callWithToken((token) =>
      fetchJson(
        `${WECHAT_API_BASE}${endpoint}?access_token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify(body),
        },
        { fetchImpl },
      ),
    )
  }

  async function uploadMedia(endpoint, queryExtra, buffer, filename) {
    return callWithToken((token) => {
      const form = new FormData()
      const mime = guessMimeType(filename)
      form.append('media', new Blob([buffer], { type: mime }), filename)
      const qs = new URLSearchParams({ access_token: token, ...queryExtra })
      return fetchJson(
        `${WECHAT_API_BASE}${endpoint}?${qs.toString()}`,
        { method: 'POST', body: form },
        { fetchImpl },
      )
    })
  }

  function toWechatArticlePayload(article, thumbMediaId) {
    return {
      title: article.title,
      author: article.author || '',
      digest: article.digest || '',
      content: article.contentHtml,
      content_source_url: article.contentSourceUrl || '',
      thumb_media_id: thumbMediaId,
      need_open_comment: Number(article.needOpenComment || 0),
      only_fans_can_comment: Number(article.onlyFansCanComment || 0),
    }
  }

  return {
    mode: 'direct',
    async health() {
      await getAccessToken(false)
      return { ok: true, configured: true, mode: 'direct' }
    },
    async uploadInlineImage(buffer, filename = 'image.jpg') {
      const res = await uploadMedia('/cgi-bin/media/uploadimg', {}, buffer, filename)
      if (!res?.url) {
        throw new WeChatApiError('WeChat uploadimg response missing url', { payload: res })
      }
      return { url: res.url }
    },
    async uploadCoverImage(buffer, filename = 'cover.jpg') {
      const res = await uploadMedia(
        '/cgi-bin/material/add_material',
        { type: 'image' },
        buffer,
        filename,
      )
      if (!res?.media_id) {
        throw new WeChatApiError('WeChat add_material response missing media_id', {
          payload: res,
        })
      }
      return { media_id: res.media_id, url: res.url || '' }
    },
    async createDraft(article) {
      let thumbMediaId = article.thumbMediaId
      if (article.coverBuffer) {
        const uploaded = await this.uploadCoverImage(
          article.coverBuffer,
          article.coverFilename || 'cover.jpg',
        )
        thumbMediaId = uploaded.media_id
      }
      if (!thumbMediaId) {
        throw new Error('Creating a draft requires a cover image or thumb_media_id.')
      }
      const res = await postJson('/cgi-bin/draft/add', {
        articles: [toWechatArticlePayload(article, thumbMediaId)],
      })
      return { media_id: res.media_id }
    },
    async updateDraft(mediaId, article, index = 0) {
      let thumbMediaId = article.thumbMediaId
      if (article.coverBuffer) {
        const uploaded = await this.uploadCoverImage(
          article.coverBuffer,
          article.coverFilename || 'cover.jpg',
        )
        thumbMediaId = uploaded.media_id
      }
      if (!thumbMediaId) {
        throw new Error('Updating a draft requires a cover image or thumb_media_id.')
      }
      await postJson('/cgi-bin/draft/update', {
        media_id: mediaId,
        index,
        articles: toWechatArticlePayload(article, thumbMediaId),
      })
      return { media_id: mediaId }
    },
    async listDrafts({ offset = 0, count = 20, noContent = 1 } = {}) {
      return postJson('/cgi-bin/draft/batchget', {
        offset,
        count,
        no_content: noContent,
      })
    },
    async getDraft(mediaId) {
      return postJson('/cgi-bin/draft/get', { media_id: mediaId })
    },
    async listMaterials({ type = 'image', offset = 0, count = 20 } = {}) {
      return postJson('/cgi-bin/material/batchget_material', {
        type,
        offset,
        count,
      })
    },
  }
}

export function createPublisher(config, deps = {}) {
  if (config.mode === 'relay') {
    return createRelayPublisher(config, deps)
  }
  if (config.mode === 'direct') {
    return createDirectPublisher(config, deps)
  }
  throw new Error(
    `Current mode is "${config.mode}". Publishing to WeChat draft box requires "relay" or "direct" mode. Run "doctor" or see references/setup-guide.md.`,
  )
}
