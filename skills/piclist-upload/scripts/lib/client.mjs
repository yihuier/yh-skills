import fs from 'node:fs'
import path from 'node:path'

const MIME_BY_EXT = {
  // Images
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  // Videos
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  // Audio
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  // Documents & Archives
  '.pdf': 'application/pdf',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
}

export function guessMimeType(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase()
  return MIME_BY_EXT[ext] || 'application/octet-stream'
}

export function buildEndpointUrl(endpoint, { key, picbed, configName } = {}) {
  const url = new URL(endpoint)
  if (picbed) {
    url.searchParams.set('picbed', picbed)
  }
  if (configName) {
    url.searchParams.set('configName', configName)
  }
  if (key) {
    url.searchParams.set('key', key)
  }
  return url.toString()
}

export function redactUrl(rawUrl) {
  try {
    const url = new URL(rawUrl)
    if (url.searchParams.has('key')) {
      url.searchParams.set('key', '***')
    }
    return url.toString()
  } catch {
    return String(rawUrl || '').replace(/([?&]key=)[^&\s"']+/gi, '$1***')
  }
}

export function redactSecrets(text, key) {
  let out = String(text || '')
  if (key) {
    out = out.split(key).join('***')
    const encoded = encodeURIComponent(key)
    if (encoded !== key) {
      out = out.split(encoded).join('***')
    }
  }
  return out.replace(/([?&]key=)[^&\s"']+/gi, '$1***')
}

async function fetchPayloadWithTimeout(url, options, timeoutMs, fetchImpl = fetch) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, {
      ...options,
      signal: controller.signal,
    })
    const text = await res.text()
    let json = null
    if (text) {
      try {
        json = JSON.parse(text)
      } catch {
        json = null
      }
    }
    return { res, text, json }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(`Request timed out after ${timeoutMs} ms`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

export function inspectLocalFile(filePath) {
  const absPath = path.resolve(filePath)
  if (!fs.existsSync(absPath)) {
    throw new Error(`File not found: ${absPath}`)
  }
  const stat = fs.statSync(absPath)
  if (!stat.isFile()) {
    throw new Error(`Not a regular file: ${absPath}`)
  }
  if (stat.size === 0) {
    throw new Error(`File is empty (0 bytes): ${absPath}`)
  }
  return {
    absPath,
    filename: path.basename(absPath),
    sizeBytes: stat.size,
    mimeType: guessMimeType(absPath),
  }
}

export async function checkHealth(config, { fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  const targetUrl = buildEndpointUrl(config.heartbeatUrl, {
    key: config.key,
  })
  const safeUrl = redactUrl(targetUrl)

  try {
    const { res, text, json } = await fetchPayloadWithTimeout(
      targetUrl,
      { method: 'GET' },
      Math.min(timeoutMs, config.timeoutMs),
      fetchImpl,
    )

    if (res.ok && json && json.success === true) {
      return {
        ok: true,
        reachable: true,
        status: res.status,
        endpoint: safeUrl,
        heartbeat: json.result ?? 'alive',
      }
    }

    // Legacy PicGo servers may not expose /heartbeat and reply 404/405 while running.
    if (res.status === 404 || res.status === 405) {
      return {
        ok: true,
        reachable: true,
        status: res.status,
        endpoint: safeUrl,
        legacy: true,
        note: 'Server is listening on this port without /heartbeat (likely PicGo or an older PicList).',
      }
    }

    return {
      ok: false,
      reachable: true,
      status: res.status,
      endpoint: safeUrl,
      error: redactSecrets(
        (json && (json.message || json.error)) || text || `HTTP ${res.status}`,
        config.key,
      ),
    }
  } catch (err) {
    return {
      ok: false,
      reachable: false,
      endpoint: safeUrl,
      error: redactSecrets(err?.message || String(err), config.key),
      hint: 'Ensure PicList (or PicGo) is running and its built-in HTTP Server is enabled (default port 36677).',
    }
  }
}

export async function uploadFile(filePath, config, { fetchImpl = fetch } = {}) {
  const meta = inspectLocalFile(filePath)
  const targetUrl = buildEndpointUrl(config.uploadUrl, {
    key: config.key,
    picbed: config.picbed,
    configName: config.configName,
  })

  let requestOptions
  if (config.effectiveTransport === 'multipart') {
    const form = new FormData()
    const blob =
      typeof fs.openAsBlob === 'function'
        ? await fs.openAsBlob(meta.absPath, { type: meta.mimeType })
        : new Blob([fs.readFileSync(meta.absPath)], { type: meta.mimeType })
    form.append('file', blob, meta.filename)
    requestOptions = {
      method: 'POST',
      body: form,
    }
  } else {
    requestOptions = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        list: [meta.absPath],
      }),
    }
  }

  let res
  let text
  let json
  try {
    ;({ res, text, json } = await fetchPayloadWithTimeout(
      targetUrl,
      requestOptions,
      config.timeoutMs,
      fetchImpl,
    ))
  } catch (err) {
    throw new Error(
      `Failed to upload "${meta.filename}" to ${redactUrl(targetUrl)}: ${redactSecrets(
        err?.message || String(err),
        config.key,
      )}`,
    )
  }

  if (!res.ok) {
    const detail =
      (json && (json.message || json.error)) || text || `HTTP ${res.status}`
    throw new Error(
      `PicList upload failed for "${meta.filename}" (HTTP ${res.status}): ${redactSecrets(
        detail,
        config.key,
      )}`,
    )
  }

  if (!json || json.success !== true || !Array.isArray(json.result) || json.result.length === 0) {
    const detail =
      (json && (json.message || json.error)) || text || 'Unexpected empty response'
    throw new Error(
      `PicList rejected upload for "${meta.filename}": ${redactSecrets(
        detail,
        config.key,
      )}`,
    )
  }

  const first = json.result[0]
  const uploadedUrl =
    typeof first === 'string'
      ? first.trim()
      : first && typeof first === 'object' && typeof first.imgUrl === 'string'
        ? first.imgUrl.trim()
        : ''

  if (!uploadedUrl) {
    throw new Error(
      `PicList returned no URL for "${meta.filename}": ${redactSecrets(
        JSON.stringify(json.result),
        config.key,
      )}`,
    )
  }

  return {
    file: meta.absPath,
    filename: meta.filename,
    sizeBytes: meta.sizeBytes,
    mimeType: meta.mimeType,
    transport: config.effectiveTransport,
    url: uploadedUrl,
  }
}
