import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  initConfigFile,
  parseArgs,
  runDoctor,
  runRewrite,
  runUpload,
} from '../cli.mjs'
import {
  checkHealth,
  redactSecrets,
  redactUrl,
  uploadFile,
} from '../lib/client.mjs'
import {
  getDefaultConfigCandidates,
  getDefaultConfigPath,
  loadConfig,
  normalizePiclistEndpoints,
  parseEnvContent,
  summarizeConfig,
} from '../lib/config.mjs'
import {
  applyAssetReplacements,
  scanMarkdownAssets,
} from '../lib/markdown.mjs'

function createTempDir(prefix = 'piclist-upload-test-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}

function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address()
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      })
    })
  })
}

test('normalizePiclistEndpoints parses root/upload URLs and redacts key on invalid URL errors', () => {
  const fromRoot = normalizePiclistEndpoints('http://127.0.0.1:36677/')
  assert.equal(fromRoot.baseUrl, 'http://127.0.0.1:36677')
  assert.equal(fromRoot.uploadUrl, 'http://127.0.0.1:36677/upload')
  assert.equal(fromRoot.heartbeatUrl, 'http://127.0.0.1:36677/heartbeat')

  const fromUpload = normalizePiclistEndpoints(
    'https://pic.example.com/api/upload?picbed=qiniu&configName=blog&key=topsecret',
  )
  assert.equal(fromUpload.baseUrl, 'https://pic.example.com/api')
  assert.equal(fromUpload.uploadUrl, 'https://pic.example.com/api/upload')
  assert.equal(fromUpload.heartbeatUrl, 'https://pic.example.com/api/heartbeat')
  assert.equal(fromUpload.embeddedQuery.picbed, 'qiniu')
  assert.equal(fromUpload.embeddedQuery.configName, 'blog')
  assert.equal(fromUpload.embeddedQuery.key, 'topsecret')

  assert.throws(
    () => normalizePiclistEndpoints('127.0.0.1:36677/upload?key=TOP_SECRET_123'),
    (err) => {
      assert.ok(!err.message.includes('TOP_SECRET_123'))
      assert.ok(err.message.includes('key=***'))
      return true
    },
  )
})

test('loadConfig precedence, CLI --url query overrides file config, Windows path consistency, and quote edge cases', () => {
  const parsed = parseEnvContent('SINGLE="\nPAIR="ok"\nRAW=plain')
  assert.equal(parsed.SINGLE, '"')
  assert.equal(parsed.PAIR, 'ok')
  assert.equal(parsed.RAW, 'plain')

  const winDefault = getDefaultConfigPath({
    platform: 'win32',
    env: { APPDATA: '/win/AppData/Roaming' },
    homedir: '/win/Users/alice',
  })
  const winCandidates = getDefaultConfigCandidates({
    skillDir: '/win/skill',
    platform: 'win32',
    env: { APPDATA: '/win/AppData/Roaming' },
    homedir: '/win/Users/alice',
  })
  assert.equal(winCandidates[1], path.resolve(winDefault))

  const dir = createTempDir()
  try {
    const filePath = path.join(dir, 'config.env')
    fs.writeFileSync(
      filePath,
      'PICLIST_URL=http://127.0.0.1:36677\nPICLIST_PICBED=qiniu\nPICLIST_CONFIG_NAME=my-bucket\n',
    )

    // CLI --url with embedded picbed overrides lower-rank config.env PICLIST_PICBED
    const overridden = loadConfig({
      configPath: filePath,
      overrides: {
        PICLIST_URL: 'https://remote.example.com/upload?picbed=github&key=super%2Bsecret%2F1%3D',
      },
      env: {},
      homedir: dir,
    })
    assert.equal(overridden.effectiveTransport, 'multipart')
    assert.equal(overridden.picbed, 'github')
    assert.equal(overridden.configName, 'my-bucket')
    assert.equal(overridden.key, 'super+secret/1=')

    // Explicit CLI --picbed still beats CLI --url query at the same rank
    const explicitWins = loadConfig({
      configPath: filePath,
      overrides: {
        PICLIST_URL: 'https://remote.example.com/upload?picbed=github',
        PICLIST_PICBED: 'aliyun',
      },
      env: {},
      homedir: dir,
    })
    assert.equal(explicitWins.picbed, 'aliyun')

    const summary = summarizeConfig(overridden)
    assert.ok(!JSON.stringify(summary).includes('super+secret/1='))
    assert.match(summary.key, /^configured \(length: \d+\)$/)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('redactUrl and redactSecrets scrub both raw and URL-encoded keys', () => {
  const specialKey = 'my+Secret/123='
  const encodedKey = encodeURIComponent(specialKey)
  const raw = `http://127.0.0.1:36677/upload?picbed=qiniu&key=${encodedKey}&configName=blog`
  const redacted = redactUrl(raw)
  assert.ok(!redacted.includes(specialKey))
  assert.ok(!redacted.includes(encodedKey))

  const msg = redactSecrets(`Failed raw=${specialKey} enc=${encodedKey}`, specialKey)
  assert.ok(!msg.includes(specialKey))
  assert.ok(!msg.includes(encodedKey))
})

test('doctor checks /heartbeat, supports --check-remote=false, and handles legacy PicGo 404', async () => {
  let hitCount = 0
  const mockAlive = await startMockServer((req, res) => {
    hitCount += 1
    if (req.url?.startsWith('/heartbeat')) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: true, result: 'alive' }))
      return
    }
    res.writeHead(404)
    res.end()
  })

  const mockLegacy = await startMockServer((_req, res) => {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not Found')
  })

  try {
    const dir = createTempDir()
    const aliveCfg = loadConfig({
      skillDir: dir,
      env: { PICLIST_URL: mockAlive.url },
      homedir: dir,
    })

    const skippedRes = await runDoctor({ 'check-remote': false }, aliveCfg)
    assert.equal(skippedRes.ok, true)
    assert.equal(skippedRes.serverHealth, null)
    assert.equal(hitCount, 0)

    const aliveRes = await runDoctor({}, aliveCfg)
    assert.equal(aliveRes.ok, true)
    assert.equal(aliveRes.serverHealth.heartbeat, 'alive')
    assert.equal(hitCount, 1)

    const legacyCfg = loadConfig({
      skillDir: dir,
      env: { PICLIST_URL: mockLegacy.url },
      homedir: dir,
    })
    const legacyHealth = await checkHealth(legacyCfg)
    assert.equal(legacyHealth.ok, true)
    assert.equal(legacyHealth.legacy, true)

    fs.rmSync(dir, { recursive: true, force: true })
  } finally {
    await mockAlive.close()
    await mockLegacy.close()
  }
})

test('upload supports arbitrary files (.png and .mp4) in both json and multipart transports', async () => {
  const dir = createTempDir()
  const pngPath = path.join(dir, 'cover.png')
  const mp4Path = path.join(dir, 'demo-video.mp4')
  fs.writeFileSync(pngPath, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))
  fs.writeFileSync(mp4Path, Buffer.from('00000018ftypmp42fakevideo'))

  const received = []
  const mock = await startMockServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1')
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const bodyBuf = Buffer.concat(chunks)
      const ct = req.headers['content-type'] || ''
      received.push({
        pathname: reqUrl.pathname,
        query: Object.fromEntries(reqUrl.searchParams.entries()),
        contentType: ct,
      })

      if (ct.includes('application/json')) {
        const parsed = JSON.parse(bodyBuf.toString('utf8'))
        const name = path.basename(parsed.list[0])
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ success: true, result: [`https://cdn.example.com/json/${name}`] }))
        return
      }

      if (ct.includes('multipart/form-data')) {
        const text = bodyBuf.toString('utf8')
        const filenameMatch = text.match(/filename="([^"]+)"/)
        const name = filenameMatch ? filenameMatch[1] : 'unknown'
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            success: true,
            result: [`https://cdn.example.com/multipart/${name}`],
          }),
        )
        return
      }

      res.writeHead(400)
      res.end()
    })
  })

  try {
    const jsonCfg = loadConfig({
      skillDir: dir,
      env: {
        PICLIST_URL: mock.url,
        PICLIST_PICBED: 'qiniu',
        PICLIST_CONFIG_NAME: 'my-bucket',
        PICLIST_TRANSPORT: 'json',
      },
      homedir: dir,
    })

    const resJson = await runUpload([pngPath, mp4Path], {}, jsonCfg)
    assert.equal(resJson.ok, true)
    assert.equal(resJson.uploaded.length, 2)
    assert.equal(resJson.uploaded[0].url, 'https://cdn.example.com/json/cover.png')
    assert.equal(resJson.uploaded[1].url, 'https://cdn.example.com/json/demo-video.mp4')
    assert.equal(resJson.uploaded[1].mimeType, 'video/mp4')
    assert.equal(received[0].query.picbed, 'qiniu')
    assert.equal(received[0].query.configName, 'my-bucket')

    const multiCfg = loadConfig({
      skillDir: dir,
      env: {
        PICLIST_URL: mock.url,
        PICLIST_TRANSPORT: 'multipart',
        PICLIST_KEY: 'secret-token',
      },
      homedir: dir,
    })

    const mp4Upload = await uploadFile(mp4Path, multiCfg)
    assert.equal(mp4Upload.transport, 'multipart')
    assert.equal(mp4Upload.url, 'https://cdn.example.com/multipart/demo-video.mp4')
    assert.equal(received[2].query.key, 'secret-token')
  } finally {
    await mock.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('markdown rewrite handles code fences, deduplication, cover/obsidian/video/links, and edge cases cleanly', async () => {
  const dir = createTempDir()
  const assetsDir = path.join(dir, 'assets')
  fs.mkdirSync(assetsDir, { recursive: true })

  const coverPath = path.join(assetsDir, '封面图.png')
  const imgPath = path.join(assetsDir, 'demo.png')
  const videoPath = path.join(assetsDir, 'clip.mp4')
  const spaceImgPath = path.join(assetsDir, 'my image.png')
  const parenImgPath = path.join(assetsDir, 'a(1).png')
  const emptyImgPath = path.join(assetsDir, 'empty.png')
  fs.writeFileSync(coverPath, Buffer.from('fake-cover-png'))
  fs.writeFileSync(imgPath, Buffer.from('fake-img-png'))
  fs.writeFileSync(videoPath, Buffer.from('fake-video-mp4'))
  fs.writeFileSync(spaceImgPath, Buffer.from('fake-space-png'))
  fs.writeFileSync(parenImgPath, Buffer.from('fake-paren-png'))
  fs.writeFileSync(emptyImgPath, Buffer.alloc(0))

  const mdPath = path.join(dir, 'article.md')
  const originalMd = `---
title: 测试文章
cover: ./assets/封面图.png
---

# 标题

\`\`\`inline-triple\`\`\` 后面紧跟正常图片：![示例图](./assets/demo.png "标题")

孤立反引号 \` 在这一段里

下一段图片不会被吞掉：![再来一次](./assets/demo.png)

带空格路径：![空格](./assets/my image.png) 和转义括号：![括号](./assets/a\\(1\\).png)

带链接的图片：[![缩略图](./assets/demo.png)](https://example.com) 和 [![站内](./assets/demo.png)](./other.md)

嵌套 HTML title 防重叠：![嵌套](./assets/demo.png "<img src='./assets/my image.png'>") TAIL

HTML data-src 不误伤真 src：<img data-src="./assets/my image.png" src="./assets/demo.png">

Obsidian 嵌入：![[demo.png|300]] 和 ![[clip.mp4]]

HTML 视频：<video src="./assets/clip.mp4" controls></video>

普通视频链接：[点击看演示](./assets/clip.mp4) 和 [站内笔记](./other.md)

外链保留：![远程](https://cdn.example.com/already-remote.png)

行内代码不改：\`![fake](./assets/demo.png)\`

\`\`\`markdown
![代码块里不改](./assets/demo.png)
<video src="./assets/clip.mp4"></video>
\`\`\`
`
  fs.writeFileSync(mdPath, originalMd, 'utf8')

  const uploadedPaths = []
  const mock = await startMockServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      const p = parsed.list[0]
      uploadedPaths.push(p)
      const base = path.basename(p)
      // Return a URL with parentheses for a(1).png to test angle-bracket wrapping
      const url =
        base === 'a(1).png'
          ? `https://cdn.test/files/${base}`
          : `https://cdn.test/${encodeURIComponent(base)}`
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ success: true, result: [url] }))
    })
  })

  try {
    const cfg = loadConfig({
      skillDir: dir,
      env: { PICLIST_URL: mock.url },
      homedir: dir,
    })

    // Dry-run validates 0-byte empty file as invalidLocal
    const emptyMdPath = path.join(dir, 'with-empty.md')
    fs.writeFileSync(emptyMdPath, '![empty](./assets/empty.png)\n', 'utf8')
    const emptyDry = await runRewrite(emptyMdPath, { 'dry-run': true }, cfg)
    assert.equal(emptyDry.ok, false)
    assert.equal(emptyDry.invalidLocal.length, 1)

    // Without --assets-dir, unresolved Obsidian embed blocks write by default
    const missingRes = await runRewrite(mdPath, { 'include-links': true }, cfg)
    assert.equal(missingRes.ok, false)
    assert.equal(missingRes.wroteFile, false)
    assert.equal(missingRes.missingLocal.length, 2)

    // Real rewrite uploads each of the 5 unique local files once
    const outPath = path.join(dir, 'article-out.md')
    const writeRes = await runRewrite(
      mdPath,
      { 'include-links': true, 'assets-dir': assetsDir, out: outPath },
      cfg,
    )
    assert.equal(writeRes.ok, true)
    assert.equal(writeRes.wroteFile, true)
    assert.equal(uploadedPaths.length, 5)

    const rewritten = fs.readFileSync(outPath, 'utf8')
    assert.ok(rewritten.includes('cover: https://cdn.test/%E5%B0%81%E9%9D%A2%E5%9B%BE.png'))
    assert.ok(rewritten.includes('![示例图](https://cdn.test/demo.png "标题")'))
    assert.ok(rewritten.includes('![再来一次](https://cdn.test/demo.png)'))
    assert.ok(rewritten.includes('![空格](https://cdn.test/my%20image.png)'))
    assert.ok(rewritten.includes('![括号](<https://cdn.test/files/a(1).png>)'))
    assert.ok(rewritten.includes('[![缩略图](https://cdn.test/demo.png)](https://example.com)'))
    assert.ok(rewritten.includes('[![站内](https://cdn.test/demo.png)](./other.md)'))
    assert.ok(
      rewritten.includes(
        '![嵌套](https://cdn.test/demo.png "<img src=\'./assets/my image.png\'>") TAIL',
      ),
    )
    assert.ok(
      rewritten.includes(
        '<img data-src="./assets/my image.png" src="https://cdn.test/demo.png">',
      ),
    )
    assert.ok(rewritten.includes('![demo.png](https://cdn.test/demo.png)'))
    assert.ok(rewritten.includes('[clip.mp4](https://cdn.test/clip.mp4)'))
    assert.ok(rewritten.includes('<video src="https://cdn.test/clip.mp4" controls></video>'))
    assert.ok(rewritten.includes('[点击看演示](https://cdn.test/clip.mp4)'))
    assert.ok(rewritten.includes('[站内笔记](./other.md)'))
    assert.ok(rewritten.includes('![远程](https://cdn.example.com/already-remote.png)'))
    assert.ok(rewritten.includes('`![fake](./assets/demo.png)`'))
    assert.ok(rewritten.includes('![代码块里不改](./assets/demo.png)'))
    assert.ok(rewritten.includes('<video src="./assets/clip.mp4"></video>'))

    // Verify applyAssetReplacements hard guard against overlapping spans
    const fakeOverlaps = [
      {
        resolvedPath: imgPath,
        start: 0,
        end: 10,
        formatReplacement: () => 'OUTER',
      },
      {
        resolvedPath: imgPath,
        start: 5,
        end: 15,
        formatReplacement: () => 'INNER',
      },
    ]
    const guardRes = applyAssetReplacements('0123456789abcdef', fakeOverlaps, new Map([[imgPath, 'X']]))
    assert.equal(guardRes.replacedCount, 1)
    assert.equal(guardRes.content, '01234INNERf')
  } finally {
    await mock.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('parseArgs and initConfigFile handle flags properly', () => {
  const { positionals, flags } = parseArgs([
    'upload',
    './a.png',
    './b.mp4',
    '--picbed',
    'qiniu',
    '--config-name=blog',
    '--dry-run',
  ])
  assert.deepEqual(positionals, ['upload', './a.png', './b.mp4'])
  assert.equal(flags.picbed, 'qiniu')
  assert.equal(flags['config-name'], 'blog')
  assert.equal(flags['dry-run'], true)

  const dir = createTempDir()
  try {
    fs.writeFileSync(path.join(dir, 'config.env.example'), 'PICLIST_URL=http://127.0.0.1:36677\n')
    const initRes = initConfigFile({ local: true }, { skillDir: dir })
    assert.equal(initRes.created, true)
    assert.ok(fs.existsSync(path.join(dir, 'config.env')))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
