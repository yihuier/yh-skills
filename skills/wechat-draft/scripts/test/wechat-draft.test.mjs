import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  downloadRemoteImage,
  initConfigFile,
  isSameFilePath,
  loadDocument,
  parseArgs,
  parseNonNegativeInt,
  pushDocument,
} from '../cli.mjs'
import {
  getDefaultConfigCandidates,
  loadConfig,
  parseEnvContent,
  summarizeConfig,
} from '../lib/config.mjs'
import {
  deriveDigest,
  extractLeadingH1,
  isWechatHostedUrl,
  normalizeObsidianImages,
  parseFrontmatter,
  resolveLocalAsset,
} from '../lib/frontmatter.mjs'
import { buildPreviewHtml } from '../lib/preview-page.mjs'
import {
  WeChatApiError,
  createDirectPublisher,
  createRelayPublisher,
  extractWhitelistIp,
} from '../lib/publisher.mjs'
import { renderWechatHtml } from '../lib/renderer.mjs'
import { listThemes } from '../lib/themes/index.mjs'

test('all 6 themes render clean WeChat HTML without copy buttons', async () => {
  const sample = [
    '# 主标题',
    '',
    '这是一段 **重点强调** 和 *斜体* 以及 `inline_code` 的正文，带 [链接](https://example.com)。',
    '',
    '## 二级章节',
    '',
    '> 引用一段内容',
    '>',
    '> 第二段引用',
    '',
    '1. 第一步',
    '2. 第二步',
    '',
    '- 无序一项',
    '  - 嵌套子项',
    '',
    '| 列 A | 列 B |',
    '| --- | --- |',
    '| 值 1 | 值 2 |',
    '',
    '```js',
    'const greet = (name) => `hello ${name}`',
    '```',
    '',
    '---',
  ].join('\n')

  const themes = listThemes()
  assert.equal(themes.length, 6)

  for (const theme of themes) {
    const result = await renderWechatHtml(sample, { themeId: theme.id })
    assert.equal(result.theme.id, theme.id)
    assert.match(result.html, /^<section style=/)
    assert.ok(result.html.includes('const'), `${theme.id} should include code content`)
    assert.ok(!result.html.includes('d2w-code-copy'), `${theme.id} must not include copy button class`)
    assert.ok(!result.html.includes('<button'), `${theme.id} must not include <button> tags`)
    assert.ok(!result.html.includes('data-code='), `${theme.id} must not include data-code attributes`)
    assert.ok(!result.html.includes('<ul'), `${theme.id} should use section-based lists`)
    assert.ok(!result.html.includes('<ol'), `${theme.id} should use section-based ordered lists`)
  }
})

test('unknown code fence language falls back safely without throwing', async () => {
  const md = '```totally-unknown-lang-xyz\nfoo <bar> & baz\n```'
  const result = await renderWechatHtml(md, { themeId: 'ink-code' })
  assert.ok(result.html.includes('foo &lt;bar&gt; &amp; baz'))
})

test('sanitize-html blocks data: URI in push mode but allows it in preview mode', async () => {
  const md = '![demo](data:image/png;base64,iVBORw0KGgo=)'
  const pushHtml = await renderWechatHtml(md, { allowDataImages: false })
  assert.ok(!pushHtml.html.includes('data:image/png'))

  const previewHtml = await renderWechatHtml(md, { allowDataImages: true })
  assert.ok(previewHtml.html.includes('data:image/png;base64,iVBORw0KGgo='))
})

test('token-level image resolver skips inline code and code fences, and handles parentheses in filenames', async () => {
  const raw = [
    '---',
    'title: "测试文章：前后端"',
    'author: 示例作者',
    'theme: ink-code',
    'need_open_comment: 1',
    '---',
    '',
    '# 应该被剥离的首行标题',
    '',
    '行内代码里的 `![alt](inline-fake.png)` 和 `![[inline-obsidian.png]]` 不应被当成图片。',
    '',
    '![[photo (1).png|封面说明]]',
    '',
    '![架构图](diagram(1).png)',
    '',
    '![重复引用](diagram(1).png)',
    '',
    '```md',
    '![代码块里的假图](fake.png)',
    '![[fake-obsidian.png]]',
    '```',
  ].join('\n')

  const { meta, body } = parseFrontmatter(raw)
  assert.equal(meta.title, '测试文章：前后端')
  assert.equal(meta.author, '示例作者')
  assert.equal(meta.theme, 'ink-code')
  assert.equal(meta.need_open_comment, 1)

  const stripped = extractLeadingH1(body, { strip: true })
  assert.equal(stripped.title, '应该被剥离的首行标题')
  assert.ok(!stripped.body.includes('# 应该被剥离的首行标题'))

  const normalized = normalizeObsidianImages(stripped.body)
  assert.ok(normalized.includes('![封面说明](<photo (1).png>)'))
  assert.ok(normalized.includes('`![[inline-obsidian.png]]`'))
  assert.ok(normalized.includes('![[fake-obsidian.png]]'))

  const resolvedCalls = []
  const rendered = await renderWechatHtml(stripped.body, {
    themeId: 'qinghe-note',
    imageResolver: async (src) => {
      resolvedCalls.push(src)
      return `https://mmbiz.qpic.cn/mock/${encodeURIComponent(src)}`
    },
  })

  // Deduplicated and excludes inline/fenced code examples
  assert.deepEqual(resolvedCalls, ['photo%20(1).png', 'diagram(1).png'])
  assert.ok(rendered.html.includes('https://mmbiz.qpic.cn/mock/diagram(1).png'))
  assert.ok(rendered.html.includes('![alt](inline-fake.png)'))
  assert.ok(rendered.html.includes('![[inline-obsidian.png]]'))

  const digest = deriveDigest('## 标题\n\n第一段**加粗**内容和[链接](https://a.com)。')
  assert.equal(digest, '标题 第一段加粗内容和链接。')
})

test('isWechatHostedUrl only trusts qpic.cn and mmbiz.qlogo.cn', () => {
  assert.equal(isWechatHostedUrl('https://mmbiz.qpic.cn/sz_mmbiz_jpg/abc/0'), true)
  assert.equal(isWechatHostedUrl('https://mmbiz.qlogo.cn/mmbiz_png/abc/0'), true)
  assert.equal(isWechatHostedUrl('https://docs.qq.com/image/foo.png'), false)
  assert.equal(isWechatHostedUrl('https://example.com/a.png'), false)
})

test('resolveLocalAsset locates files in baseDir and assetsDir', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-draft-test-'))
  try {
    const imgDir = path.join(tmp, 'assets')
    fs.mkdirSync(imgDir)
    const imgPath = path.join(imgDir, 'pic.png')
    fs.writeFileSync(imgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]))

    assert.equal(resolveLocalAsset('pic.png', { baseDir: tmp }), imgPath)
    assert.equal(resolveLocalAsset('https://example.com/a.png', { baseDir: tmp }), null)
    assert.equal(resolveLocalAsset('missing.png', { baseDir: tmp }), null)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('config parsing, mode auto-detection, explicit missing config error, and secret masking', () => {
  const parsed = parseEnvContent(`
    # comment
    export WECHAT_RELAY_URL="https://relay.example.com/"
    WECHAT_RELAY_TOKEN='super-secret-token-123456'
  `)
  assert.equal(parsed.WECHAT_RELAY_URL, 'https://relay.example.com/')
  assert.equal(parsed.WECHAT_RELAY_TOKEN, 'super-secret-token-123456')

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-draft-cfg-'))
  try {
    const cfgPath = path.join(tmp, 'config.env')
    fs.writeFileSync(
      cfgPath,
      'WECHAT_RELAY_URL=https://relay.example.com/\nWECHAT_RELAY_TOKEN=secret-abc-999\n',
    )
    const cfg = loadConfig({ configPath: cfgPath })
    assert.equal(cfg.mode, 'relay')
    assert.equal(cfg.relayUrl, 'https://relay.example.com')

    const summary = summarizeConfig(cfg)
    const serialized = JSON.stringify(summary)
    assert.ok(!serialized.includes('secret-abc-999'), 'summary must never leak token')
    assert.match(summary.relay.token, /configured/)

    assert.throws(
      () => loadConfig({ configPath: path.join(tmp, 'nonexistent.env') }),
      /Config file not found/,
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('CLI parseArgs handles boolean=false, --with-content, missing values, and int validation', () => {
  const r1 = parseArgs(['push', 'a.md', '--dry-run=false', '--with-content', '--title', 'Hello'])
  assert.deepEqual(r1.positionals, ['push', 'a.md'])
  assert.equal(r1.flags['dry-run'], false)
  assert.equal(r1.flags['with-content'], true)
  assert.equal(r1.flags.title, 'Hello')

  assert.throws(() => parseArgs(['push', 'a.md', '--title']), /Missing required value/)
  assert.throws(() => parseArgs(['push', 'a.md', '--title', '--dry-run']), /Missing required value/)
  assert.throws(() => parseArgs(['push', 'a.md', '--dry-run=maybe']), /Invalid boolean/)
  assert.throws(() => parseArgs(['push', 'a.md', '--unknown-flag']), /Unknown option/)

  assert.equal(parseNonNegativeInt('0', 'offset', 0), 0)
  assert.equal(parseNonNegativeInt('15', 'count', 20, { min: 1, max: 20 }), 15)
  assert.throws(() => parseNonNegativeInt('abc', 'count', 20), /non-negative integer/)
  assert.throws(() => parseNonNegativeInt('25', 'count', 20, { min: 1, max: 20 }), /range 1\.\.20/)
})

test('CLI --thumb-media-id overrides frontmatter cover and rejects conflicting cover flags', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-draft-doc-'))
  try {
    const mdFile = path.join(tmp, 'post.md')
    fs.writeFileSync(
      mdFile,
      '---\ntitle: 测试\ncover: ./deleted-old-cover.png\n---\n正文内容\n',
    )
    const cfg = { defaultTheme: 'qinghe-note', defaultAuthor: '' }

    const doc = loadDocument(mdFile, { 'thumb-media-id': 'media_cover_999' }, cfg)
    assert.equal(doc.coverRef, '')
    assert.equal(doc.thumbMediaId, 'media_cover_999')

    assert.throws(
      () =>
        loadDocument(
          mdFile,
          { cover: './a.png', 'thumb-media-id': 'media_cover_999' },
          cfg,
        ),
      /Cannot pass both/,
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('pushDocument update reuses existing draft thumb_media_id when cover omitted', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-draft-upd-'))
  try {
    const mdFile = path.join(tmp, 'post.md')
    fs.writeFileSync(mdFile, '# 更新标题\n\n更新后的正文内容。\n')
    const cfg = { mode: 'relay', defaultTheme: 'qinghe-note', defaultAuthor: '' }
    const doc = loadDocument(mdFile, { 'media-id': 'draft_existing_1' }, cfg)

    let receivedUpdate = null
    const fakePublisher = {
      mode: 'relay',
      async getDraft(id) {
        assert.equal(id, 'draft_existing_1')
        return { news_item: [{ thumb_media_id: 'reused_thumb_42' }] }
      },
      async updateDraft(id, article, index) {
        receivedUpdate = { id, article, index }
        return { media_id: id }
      },
    }

    const res = await pushDocument(doc, {}, cfg, { publisher: fakePublisher })
    assert.equal(res.action, 'update_draft')
    assert.equal(res.media_id, 'draft_existing_1')
    assert.equal(receivedUpdate.article.thumbMediaId, 'reused_thumb_42')
    assert.equal(receivedUpdate.article.coverBuffer, null)
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('relay publisher calls expected endpoints with Bearer auth', async () => {
  const calls = []
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body })
    if (url.endsWith('/media/uploadimg')) {
      return new Response(JSON.stringify({ ok: true, url: 'https://mmbiz.qpic.cn/img1' }), {
        status: 200,
      })
    }
    if (url.endsWith('/draft')) {
      return new Response(JSON.stringify({ ok: true, media_id: 'draft_123' }), {
        status: 200,
      })
    }
    return new Response(JSON.stringify({ ok: true, configured: true }), { status: 200 })
  }

  const pub = createRelayPublisher(
    { relayUrl: 'https://relay.example.com', relayToken: 'tok-xyz' },
    { fetchImpl: mockFetch },
  )

  const uploaded = await pub.uploadInlineImage(Buffer.from('img'), 'a.png')
  assert.equal(uploaded.url, 'https://mmbiz.qpic.cn/img1')

  const created = await pub.createDraft({
    title: 'Hello',
    contentHtml: '<section><p>Hi</p></section>',
    thumbMediaId: 'thumb_1',
  })
  assert.equal(created.media_id, 'draft_123')
  assert.equal(calls[0].headers.Authorization, 'Bearer tok-xyz')
  assert.equal(calls[1].url, 'https://relay.example.com/draft')
})

test('direct publisher extracts IP whitelist hint on 40164, refreshes expired token, and rejects non-2xx', async () => {
  assert.equal(
    extractWhitelistIp('invalid ip 203.0.113.42 ipv6 ::ffff:203.0.113.42, not in whitelist'),
    '203.0.113.42',
  )

  const pub40164 = createDirectPublisher(
    { appId: 'wx123456', appSecret: 'sec123456' },
    {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            errcode: 40164,
            errmsg: 'invalid ip 203.0.113.42, not in whitelist rid: abc',
          }),
          { status: 200 },
        ),
    },
  )

  await assert.rejects(
    () => pub40164.health(),
    (err) => {
      assert.ok(err instanceof WeChatApiError)
      assert.equal(err.errcode, 40164)
      assert.ok(err.hint.includes('203.0.113.42'))
      return true
    },
  )

  // Expired token 40001 triggers force_refresh retry
  let tokenCount = 0
  let draftAttempts = 0
  const pubRetry = createDirectPublisher(
    { appId: 'wx123456', appSecret: 'sec123456' },
    {
      fetchImpl: async (url) => {
        if (url.includes('/cgi-bin/stable_token')) {
          tokenCount += 1
          return new Response(
            JSON.stringify({ access_token: `tok_${tokenCount}`, expires_in: 7200 }),
            { status: 200 },
          )
        }
        draftAttempts += 1
        if (draftAttempts === 1) {
          return new Response(JSON.stringify({ errcode: 40001, errmsg: 'invalid credential' }), {
            status: 200,
          })
        }
        return new Response(JSON.stringify({ total_count: 1, item: [] }), { status: 200 })
      },
    },
  )
  const listed = await pubRetry.listDrafts()
  assert.equal(listed.total_count, 1)
  assert.equal(tokenCount, 2)
  assert.equal(draftAttempts, 2)

  // Non-2xx without errcode must throw
  const pub502 = createDirectPublisher(
    { appId: 'wx123456', appSecret: 'sec123456' },
    {
      fetchImpl: async () => new Response(JSON.stringify({ message: 'bad gateway' }), { status: 502 }),
    },
  )
  await assert.rejects(() => pub502.health(), /HTTP error \(502\)/)
})

test('downloadRemoteImage validates content-type and max size', async () => {
  await assert.rejects(
    () =>
      downloadRemoteImage('https://example.com/not-image', {
        fetchImpl: async () =>
          new Response('<html>oops</html>', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
      }),
    /did not return an image/,
  )

  await assert.rejects(
    () =>
      downloadRemoteImage('https://example.com/huge.png', {
        maxBytes: 4,
        fetchImpl: async () =>
          new Response(Buffer.from('12345678'), {
            status: 200,
            headers: { 'content-type': 'image/png', 'content-length': '8' },
          }),
      }),
    /exceeds max size/,
  )
})

test('buildPreviewHtml creates standalone page with copy button and escaped metadata', () => {
  const html = buildPreviewHtml({
    title: '标题 <script>x</script>',
    digest: '摘要',
    author: '作者',
    themeName: '青禾 Note',
    themeId: 'qinghe-note',
    articleHtml: '<section><p>正文</p></section>',
    wordCount: 42,
    imageCount: 1,
  })
  assert.ok(html.includes('复制公众号富文本'))
  assert.ok(html.includes('标题 &lt;script&gt;x&lt;/script&gt;'))
  assert.ok(html.includes('<article id="wechat-content"><section><p>正文</p></section></article>'))
})

test('config lookup supports self-contained skill config.env, global fallback, and Windows APPDATA', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-draft-multi-'))
  try {
    const fakeSkillDir = path.join(tmp, 'skill')
    const fakeHome = path.join(tmp, 'home')
    const globalCfg = path.join(fakeHome, '.config', 'wechat-draft', 'config.env')
    fs.mkdirSync(fakeSkillDir, { recursive: true })
    fs.mkdirSync(path.dirname(globalCfg), { recursive: true })
    fs.writeFileSync(globalCfg, 'WECHAT_DEFAULT_THEME=ink-code\n')

    // Falls back to global when skill-local config.env does not exist
    const cfgGlobal = loadConfig({
      skillDir: fakeSkillDir,
      homedir: fakeHome,
      env: {},
      platform: 'darwin',
    })
    assert.equal(cfgGlobal.configPath, globalCfg)
    assert.equal(cfgGlobal.defaultTheme, 'ink-code')

    // Prefers self-contained skill-dir config.env when present
    const localCfg = path.join(fakeSkillDir, 'config.env')
    fs.writeFileSync(localCfg, 'WECHAT_DEFAULT_THEME=warm-essay\n')
    const cfgLocal = loadConfig({
      skillDir: fakeSkillDir,
      homedir: fakeHome,
      env: {},
      platform: 'darwin',
    })
    assert.equal(cfgLocal.configPath, localCfg)
    assert.equal(cfgLocal.defaultTheme, 'warm-essay')

    // Windows candidate list includes APPDATA fallback
    const winCandidates = getDefaultConfigCandidates({
      skillDir: fakeSkillDir,
      homedir: fakeHome,
      env: { APPDATA: path.join(tmp, 'AppData', 'Roaming') },
      platform: 'win32',
    })
    assert.equal(winCandidates.length, 3)
    assert.ok(winCandidates[2].includes(path.join('AppData', 'Roaming')))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('initConfigFile copies template without clobbering existing config and Windows path check is case-insensitive', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wechat-draft-init-'))
  try {
    const target = path.join(tmp, 'my-config.env')
    const first = initConfigFile({ out: target })
    assert.equal(first.created, true)
    assert.ok(fs.existsSync(target))

    fs.writeFileSync(target, 'CUSTOM=1\n')
    const second = initConfigFile({ out: target })
    assert.equal(second.created, false)
    assert.equal(fs.readFileSync(target, 'utf8'), 'CUSTOM=1\n')

    const forced = initConfigFile({ out: target, force: true })
    assert.equal(forced.created, true)
    assert.ok(fs.readFileSync(target, 'utf8').includes('WECHAT_DEFAULT_THEME'))

    assert.equal(
      isSameFilePath('/tmp/Demo/cli.mjs', '/tmp/demo/cli.mjs', { platform: 'win32' }),
      true,
    )
    assert.equal(
      isSameFilePath('/tmp/Demo/cli.mjs', '/tmp/demo/cli.mjs', { platform: 'linux' }),
      false,
    )
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
