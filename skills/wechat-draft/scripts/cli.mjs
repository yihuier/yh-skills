#!/usr/bin/env node
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  getDefaultConfigPath,
  getSkillDir,
  loadConfig,
  summarizeConfig,
} from './lib/config.mjs'
import {
  deriveDigest,
  extractLeadingH1,
  isDataUri,
  isRemoteUrl,
  isWechatHostedUrl,
  parseFrontmatter,
  resolveLocalAsset,
} from './lib/frontmatter.mjs'
import { buildPreviewHtml } from './lib/preview-page.mjs'
import { createPublisher } from './lib/publisher.mjs'
import { renderWechatHtml } from './lib/renderer.mjs'
import { listThemes } from './lib/themes/index.mjs'

const MAX_REMOTE_IMAGE_BYTES = 10 * 1024 * 1024
const REMOTE_IMAGE_TIMEOUT_MS = 30000

const BOOLEAN_FLAGS = new Set([
  'dry-run',
  'keep-h1',
  'check-remote',
  'upload-remote-images',
  'with-content',
  'local',
  'global',
  'force',
  'help',
  'json',
])

const VALUE_FLAGS = new Set([
  'config',
  'mode',
  'relay-url',
  'relay-token',
  'default-theme',
  'theme',
  'out',
  'html-out',
  'assets-dir',
  'font-size',
  'line-height',
  'title',
  'author',
  'digest',
  'cover',
  'thumb-media-id',
  'media-id',
  'source-url',
  'need-open-comment',
  'only-fans-can-comment',
  'index',
  'offset',
  'count',
  'type',
])

export function parseArgs(argv) {
  const positionals = []
  const flags = {}

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--') || arg === '--') {
      if (arg === '--') {
        positionals.push(...argv.slice(i + 1))
        break
      }
      positionals.push(arg)
      continue
    }

    const eq = arg.indexOf('=')
    const key = eq > 0 ? arg.slice(2, eq) : arg.slice(2)
    const inlineVal = eq > 0 ? arg.slice(eq + 1) : undefined

    if (BOOLEAN_FLAGS.has(key)) {
      if (inlineVal === undefined) {
        flags[key] = true
      } else if (inlineVal === 'true' || inlineVal === '1') {
        flags[key] = true
      } else if (inlineVal === 'false' || inlineVal === '0') {
        flags[key] = false
      } else {
        throw new Error(
          `Invalid boolean value for --${key}: "${inlineVal}". Use true or false.`,
        )
      }
      continue
    }

    if (VALUE_FLAGS.has(key)) {
      if (inlineVal !== undefined) {
        flags[key] = inlineVal
      } else {
        const next = argv[i + 1]
        if (next === undefined || next.startsWith('--')) {
          throw new Error(`Missing required value for --${key}`)
        }
        flags[key] = next
        i += 1
      }
      continue
    }

    throw new Error(`Unknown option: --${key}`)
  }

  return { positionals, flags }
}

export function parseNonNegativeInt(raw, flagName, defaultValue, { min = 0, max } = {}) {
  if (raw === undefined || raw === '') {
    return defaultValue
  }
  const str = String(raw).trim()
  if (!/^\d+$/.test(str)) {
    throw new Error(`--${flagName} must be a non-negative integer, got "${raw}"`)
  }
  const num = Number.parseInt(str, 10)
  if (num < min || (max !== undefined && num > max)) {
    const range = max !== undefined ? `${min}..${max}` : `>= ${min}`
    throw new Error(`--${flagName} must be in range ${range}, got ${num}`)
  }
  return num
}

function guessMime(filePath) {
  const ext = path.extname(filePath).toLowerCase()
  switch (ext) {
    case '.png':
      return 'image/png'
    case '.gif':
      return 'image/gif'
    case '.webp':
      return 'image/webp'
    case '.svg':
      return 'image/svg+xml'
    case '.bmp':
      return 'image/bmp'
    case '.jpg':
    case '.jpeg':
    default:
      return 'image/jpeg'
  }
}

function countChineseAndWords(markdown) {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/[#>*`~_-]/g, ' ')
  const cjk = (cleaned.match(/[\u4e00-\u9fff]/g) || []).length
  const words = (cleaned.match(/[A-Za-z0-9]+/g) || []).length
  return cjk + words
}

export function loadDocument(mdPath, flags, config) {
  const absPath = path.resolve(mdPath)
  if (!fs.existsSync(absPath)) {
    throw new Error(`Markdown file not found: ${absPath}`)
  }
  const raw = fs.readFileSync(absPath, 'utf8')
  const { meta, body: bodyAfterFm } = parseFrontmatter(raw)
  const keepH1 = Boolean(flags['keep-h1'])
  const { title: h1Title, body } = extractLeadingH1(bodyAfterFm, {
    strip: !keepH1,
  })

  if (flags.cover && flags['thumb-media-id']) {
    throw new Error(
      'Cannot pass both --cover and --thumb-media-id at the same time. Choose one.',
    )
  }

  let coverRef = ''
  let thumbMediaId = ''
  if (flags.cover) {
    coverRef = String(flags.cover)
    thumbMediaId = ''
  } else if (flags['thumb-media-id']) {
    coverRef = ''
    thumbMediaId = String(flags['thumb-media-id'])
  } else {
    coverRef = meta.cover ? String(meta.cover) : ''
    thumbMediaId = meta.thumb_media_id ? String(meta.thumb_media_id) : ''
  }

  const title =
    flags.title ||
    meta.title ||
    h1Title ||
    path.basename(absPath, path.extname(absPath))

  const digest =
    flags.digest !== undefined
      ? String(flags.digest)
      : meta.digest !== undefined && meta.digest !== ''
        ? String(meta.digest)
        : deriveDigest(body)

  const author =
    flags.author !== undefined
      ? String(flags.author)
      : meta.author !== undefined && meta.author !== ''
        ? String(meta.author)
        : config.defaultAuthor || ''

  const themeId = flags.theme || meta.theme || config.defaultTheme
  const mediaId = flags['media-id'] || meta.media_id || ''
  const contentSourceUrl =
    flags['source-url'] || meta.content_source_url || ''
  const needOpenComment = parseNonNegativeInt(
    flags['need-open-comment'] ?? meta.need_open_comment,
    'need-open-comment',
    0,
    { min: 0, max: 1 },
  )
  const onlyFansCanComment = parseNonNegativeInt(
    flags['only-fans-can-comment'] ?? meta.only_fans_can_comment,
    'only-fans-can-comment',
    0,
    { min: 0, max: 1 },
  )

  return {
    absPath,
    baseDir: path.dirname(absPath),
    assetsDir: flags['assets-dir'] ? path.resolve(flags['assets-dir']) : undefined,
    meta,
    body,
    title: String(title).trim(),
    digest: String(digest).trim(),
    author: String(author).trim(),
    themeId: String(themeId).trim(),
    coverRef: coverRef.trim(),
    thumbMediaId: thumbMediaId.trim(),
    mediaId: String(mediaId).trim(),
    contentSourceUrl: String(contentSourceUrl).trim(),
    needOpenComment,
    onlyFansCanComment,
    wordCount: countChineseAndWords(body),
  }
}

function createPreviewImageResolver(doc) {
  const images = []
  const missingImages = []

  const imageResolver = async (src) => {
    if (isDataUri(src)) {
      images.push({ src: '(data-uri)', type: 'inline-data' })
      return src
    }
    if (isRemoteUrl(src)) {
      images.push({
        src,
        type: isWechatHostedUrl(src) ? 'wechat-url' : 'external-url',
      })
      return src
    }
    const localFile = resolveLocalAsset(src, {
      baseDir: doc.baseDir,
      assetsDir: doc.assetsDir,
    })
    if (!localFile) {
      missingImages.push(src)
      return src
    }
    const buf = fs.readFileSync(localFile)
    const mime = guessMime(localFile)
    images.push({ src, resolvedPath: localFile, type: 'local', bytes: buf.length })
    return `data:${mime};base64,${buf.toString('base64')}`
  }

  return { imageResolver, images, missingImages }
}

export async function downloadRemoteImage(
  url,
  { fetchImpl = fetch, timeoutMs = REMOTE_IMAGE_TIMEOUT_MS, maxBytes = MAX_REMOTE_IMAGE_BYTES } = {},
) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetchImpl(url, { signal: controller.signal })
    if (!res.ok) {
      throw new Error(`Failed to fetch remote image (HTTP ${res.status}): ${url}`)
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase()
    if (!contentType.startsWith('image/')) {
      throw new Error(
        `Remote URL did not return an image (content-type: "${contentType || 'unknown'}"): ${url}`,
      )
    }
    const contentLength = Number(res.headers.get('content-length') || 0)
    if (contentLength > maxBytes) {
      throw new Error(
        `Remote image exceeds max size (${contentLength} > ${maxBytes} bytes): ${url}`,
      )
    }

    const buffer = Buffer.from(await res.arrayBuffer())
    if (buffer.length === 0) {
      throw new Error(`Remote image is empty: ${url}`)
    }
    if (buffer.length > maxBytes) {
      throw new Error(
        `Remote image exceeds max size (${buffer.length} > ${maxBytes} bytes): ${url}`,
      )
    }

    const ext = contentType.includes('png')
      ? '.png'
      : contentType.includes('gif')
        ? '.gif'
        : contentType.includes('webp')
          ? '.webp'
          : contentType.includes('bmp')
            ? '.bmp'
            : '.jpg'
    const parsed = new URL(url)
    const rawBase = path.basename(parsed.pathname) || `remote${ext}`
    const filename = /\.[a-z0-9]{2,5}$/i.test(rawBase) ? rawBase : `${rawBase}${ext}`
    return { buffer, filename }
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error(`Timed out downloading remote image after ${timeoutMs}ms: ${url}`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

function createPublishImageResolver(
  doc,
  publisher,
  { uploadRemoteImages = false } = {},
) {
  const uploaded = []
  const externalUrls = []

  const imageResolver = async (src) => {
    if (isDataUri(src)) {
      throw new Error(
        'Inline data: URI images are not supported for WeChat push; save as a file instead.',
      )
    }
    if (isRemoteUrl(src)) {
      if (isWechatHostedUrl(src)) {
        return src
      }
      if (!uploadRemoteImages) {
        externalUrls.push(src)
        return src
      }
      const { buffer, filename } = await downloadRemoteImage(src)
      const res = await publisher.uploadInlineImage(buffer, filename)
      uploaded.push({ src, uploadedUrl: res.url, source: 'remote' })
      return res.url
    }

    const localFile = resolveLocalAsset(src, {
      baseDir: doc.baseDir,
      assetsDir: doc.assetsDir,
    })
    if (!localFile) {
      throw new Error(`Local image referenced in Markdown was not found: ${src}`)
    }
    const buffer = fs.readFileSync(localFile)
    const res = await publisher.uploadInlineImage(buffer, path.basename(localFile))
    uploaded.push({
      src,
      resolvedPath: localFile,
      uploadedUrl: res.url,
      source: 'local',
    })
    return res.url
  }

  return { imageResolver, uploaded, externalUrls }
}

function defaultPreviewPath(doc) {
  const slug = path.basename(doc.absPath, path.extname(doc.absPath))
  return path.join(os.tmpdir(), `wechat-preview-${slug}-${doc.themeId}.html`)
}

export function isSameFilePath(pathA, pathB, { platform = process.platform } = {}) {
  if (!pathA || !pathB) return false
  let a
  let b
  try {
    a = fs.realpathSync(pathA)
    b = fs.realpathSync(pathB)
  } catch {
    a = path.resolve(pathA)
    b = path.resolve(pathB)
  }
  return platform === 'win32'
    ? a.toLowerCase() === b.toLowerCase()
    : a === b
}

export function initConfigFile(flags = {}, { skillDir = getSkillDir() } = {}) {
  if (flags.local && flags.global) {
    throw new Error('Cannot pass both --local and --global. Choose one.')
  }
  const templatePath = path.join(skillDir, 'config.env.example')
  if (!fs.existsSync(templatePath)) {
    throw new Error(`Config template not found: ${templatePath}`)
  }

  let targetPath
  if (flags.out) {
    targetPath = path.resolve(flags.out)
  } else if (flags.local) {
    targetPath = path.join(skillDir, 'config.env')
  } else {
    targetPath = getDefaultConfigPath()
  }

  if (fs.existsSync(targetPath) && !flags.force) {
    return {
      ok: true,
      created: false,
      configPath: targetPath,
      message: 'Config file already exists; skipped (pass --force to overwrite).',
    }
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  fs.copyFileSync(templatePath, targetPath)
  if (process.platform !== 'win32') {
    fs.chmodSync(targetPath, 0o600)
  }

  return {
    ok: true,
    created: true,
    configPath: targetPath,
    message: `Created config file from template. Edit it to configure relay or direct mode.`,
  }
}

async function cmdDoctor(flags, config) {
  const info = {
    nodeVersion: process.version,
    config: summarizeConfig(config),
    themesCount: listThemes().length,
    remoteHealth: null,
  }

  if (flags['check-remote'] && config.mode !== 'preview') {
    const publisher = createPublisher(config)
    info.remoteHealth = await publisher.health()
  }

  console.log(JSON.stringify(info, null, 2))
}

async function cmdThemes() {
  console.log(JSON.stringify(listThemes(), null, 2))
}

async function cmdRender(mdPath, flags, config) {
  const doc = loadDocument(mdPath, flags, config)
  const { imageResolver, missingImages } = createPreviewImageResolver(doc)
  const rendered = await renderWechatHtml(doc.body, {
    themeId: doc.themeId,
    fontSize: flags['font-size'],
    lineHeight: flags['line-height'],
    allowDataImages: true,
    imageResolver,
  })

  if (flags.out) {
    const outPath = path.resolve(flags.out)
    fs.mkdirSync(path.dirname(outPath), { recursive: true })
    fs.writeFileSync(outPath, rendered.html, 'utf8')
    console.log(
      JSON.stringify(
        {
          ok: true,
          outPath,
          title: doc.title,
          theme: rendered.theme,
          missingImages,
        },
        null,
        2,
      ),
    )
  } else {
    process.stdout.write(rendered.html)
  }
}

async function cmdPreview(mdPath, flags, config) {
  const doc = loadDocument(mdPath, flags, config)
  const { imageResolver, images, missingImages } = createPreviewImageResolver(doc)
  const rendered = await renderWechatHtml(doc.body, {
    themeId: doc.themeId,
    fontSize: flags['font-size'],
    lineHeight: flags['line-height'],
    allowDataImages: true,
    imageResolver,
  })

  const outPath = path.resolve(flags.out || defaultPreviewPath(doc))
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  const pageHtml = buildPreviewHtml({
    title: doc.title,
    digest: doc.digest,
    author: doc.author,
    themeName: rendered.theme.name,
    themeId: rendered.theme.id,
    articleHtml: rendered.html,
    wordCount: doc.wordCount,
    imageCount: images.length,
  })
  fs.writeFileSync(outPath, pageHtml, 'utf8')

  if (flags['html-out']) {
    const rawOut = path.resolve(flags['html-out'])
    fs.mkdirSync(path.dirname(rawOut), { recursive: true })
    fs.writeFileSync(rawOut, rendered.html, 'utf8')
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        mode: 'preview',
        previewPath: outPath,
        title: doc.title,
        author: doc.author || null,
        digest: doc.digest,
        theme: rendered.theme,
        wordCount: doc.wordCount,
        images,
        missingImages,
      },
      null,
      2,
    ),
  )
}

export async function pushDocument(doc, flags, config, { publisher: injectedPublisher } = {}) {
  const dryRun = Boolean(flags['dry-run'])
  const isUpdate = Boolean(doc.mediaId)

  let coverResolvedPath = null
  if (doc.coverRef) {
    coverResolvedPath = resolveLocalAsset(doc.coverRef, {
      baseDir: doc.baseDir,
      assetsDir: doc.assetsDir,
    })
    if (!coverResolvedPath) {
      throw new Error(`Cover image file not found: ${doc.coverRef}`)
    }
  }

  if (dryRun || config.mode === 'preview') {
    const { imageResolver, images, missingImages } = createPreviewImageResolver(doc)
    const rendered = await renderWechatHtml(doc.body, {
      themeId: doc.themeId,
      fontSize: flags['font-size'],
      lineHeight: flags['line-height'],
      allowDataImages: true,
      imageResolver,
    })
    const previewPath = path.resolve(flags.out || defaultPreviewPath(doc))
    fs.mkdirSync(path.dirname(previewPath), { recursive: true })
    fs.writeFileSync(
      previewPath,
      buildPreviewHtml({
        title: doc.title,
        digest: doc.digest,
        author: doc.author,
        themeName: rendered.theme.name,
        themeId: rendered.theme.id,
        articleHtml: rendered.html,
        wordCount: doc.wordCount,
        imageCount: images.length,
      }),
      'utf8',
    )

    const warnings = []
    if (missingImages.length > 0) {
      warnings.push(`Missing local images: ${missingImages.join(', ')}`)
    }
    if (!coverResolvedPath && !doc.thumbMediaId && !isUpdate) {
      warnings.push(
        'Creating a new WeChat draft requires --cover <file> or --thumb-media-id <id>.',
      )
    }
    if (config.mode === 'preview' && !dryRun) {
      warnings.push(
        'WECHAT_MODE is currently "preview" (no relay or direct credentials configured). Generated local preview only.',
      )
    }

    return {
      ok: true,
      dryRun: true,
      configuredMode: config.mode,
      action: isUpdate ? 'update_draft' : 'create_draft',
      targetMediaId: doc.mediaId || null,
      previewPath,
      title: doc.title,
      author: doc.author || null,
      digest: doc.digest,
      theme: rendered.theme,
      coverPath: coverResolvedPath,
      thumbMediaId: doc.thumbMediaId || null,
      wordCount: doc.wordCount,
      images,
      missingImages,
      warnings,
    }
  }

  const publisher = injectedPublisher || createPublisher(config)
  let thumbMediaId = doc.thumbMediaId
  const index = parseNonNegativeInt(flags.index, 'index', 0)

  if (isUpdate && !coverResolvedPath && !thumbMediaId) {
    const existing = await publisher.getDraft(doc.mediaId)
    const item = existing?.news_item?.[index]
    if (item?.thumb_media_id) {
      thumbMediaId = item.thumb_media_id
    }
  }

  if (!coverResolvedPath && !thumbMediaId) {
    throw new Error(
      'WeChat draft requires a cover image (--cover <file>) or an existing permanent image ID (--thumb-media-id <id>).',
    )
  }

  const { imageResolver, uploaded, externalUrls } = createPublishImageResolver(
    doc,
    publisher,
    { uploadRemoteImages: Boolean(flags['upload-remote-images']) },
  )

  const rendered = await renderWechatHtml(doc.body, {
    themeId: doc.themeId,
    fontSize: flags['font-size'],
    lineHeight: flags['line-height'],
    allowDataImages: false,
    imageResolver,
  })

  const articlePayload = {
    title: doc.title,
    author: doc.author,
    digest: doc.digest,
    contentHtml: rendered.html,
    contentSourceUrl: doc.contentSourceUrl,
    needOpenComment: doc.needOpenComment,
    onlyFansCanComment: doc.onlyFansCanComment,
    coverBuffer: coverResolvedPath ? fs.readFileSync(coverResolvedPath) : null,
    coverFilename: coverResolvedPath ? path.basename(coverResolvedPath) : null,
    thumbMediaId,
  }

  const result = isUpdate
    ? await publisher.updateDraft(doc.mediaId, articlePayload, index)
    : await publisher.createDraft(articlePayload)

  return {
    ok: true,
    mode: publisher.mode,
    action: isUpdate ? 'update_draft' : 'create_draft',
    media_id: result.media_id,
    title: doc.title,
    digest: doc.digest,
    theme: rendered.theme,
    uploadedImages: uploaded,
    unconvertedExternalImages: externalUrls,
  }
}

async function cmdPush(mdPath, flags, config) {
  const doc = loadDocument(mdPath, flags, config)
  const output = await pushDocument(doc, flags, config)
  console.log(JSON.stringify(output, null, 2))
}

async function cmdDrafts(subcommand, rest, flags, config) {
  const publisher = createPublisher(config)
  if (subcommand === 'list') {
    const res = await publisher.listDrafts({
      offset: parseNonNegativeInt(flags.offset, 'offset', 0),
      count: parseNonNegativeInt(flags.count, 'count', 20, { min: 1, max: 20 }),
      noContent: flags['with-content'] ? 0 : 1,
    })
    console.log(JSON.stringify(res, null, 2))
    return
  }
  if (subcommand === 'get') {
    const mediaId = rest[0] || flags['media-id']
    if (!mediaId) {
      throw new Error('Usage: cli.mjs drafts get <media_id>')
    }
    const res = await publisher.getDraft(mediaId)
    console.log(JSON.stringify(res, null, 2))
    return
  }
  throw new Error(`Unknown drafts subcommand "${subcommand}". Use "list" or "get".`)
}

async function cmdMaterials(subcommand, flags, config) {
  const publisher = createPublisher(config)
  if (subcommand === 'list') {
    const res = await publisher.listMaterials({
      type: flags.type || 'image',
      offset: parseNonNegativeInt(flags.offset, 'offset', 0),
      count: parseNonNegativeInt(flags.count, 'count', 20, { min: 1, max: 20 }),
    })
    console.log(JSON.stringify(res, null, 2))
    return
  }
  throw new Error(`Unknown materials subcommand "${subcommand}". Use "list".`)
}

function printHelp() {
  console.log(`WeChat Draft CLI

Usage:
  node cli.mjs init   [--local | --global] [--out <path>] [--force]
  node cli.mjs doctor [--check-remote] [--config <path>]
  node cli.mjs themes
  node cli.mjs preview <file.md> [--theme <id>] [--out <preview.html>] [--keep-h1] [--assets-dir <dir>]
  node cli.mjs render  <file.md> [--theme <id>] [--out <article.html>] [--keep-h1]
  node cli.mjs push    <file.md> [--dry-run] [--theme <id>] [--cover <img.jpg> | --thumb-media-id <id>]
                                 [--media-id <existing_draft_id>] [--title <t>] [--author <a>] [--digest <d>]
                                 [--upload-remote-images] [--mode relay|direct|preview]
  node cli.mjs drafts list [--offset 0] [--count 20] [--with-content]
  node cli.mjs drafts get  <media_id>
  node cli.mjs materials list [--type image] [--offset 0] [--count 20]
`)
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2))
  const command = positionals[0]

  if (!command || flags.help || command === 'help') {
    printHelp()
    return
  }

  if (command === 'init') {
    console.log(JSON.stringify(initConfigFile(flags), null, 2))
    return
  }

  const config = loadConfig({
    configPath: flags.config,
    overrides: {
      WECHAT_MODE: flags.mode,
      WECHAT_RELAY_URL: flags['relay-url'],
      WECHAT_RELAY_TOKEN: flags['relay-token'],
      WECHAT_DEFAULT_THEME: flags['default-theme'],
    },
  })

  switch (command) {
    case 'doctor':
      await cmdDoctor(flags, config)
      break
    case 'themes':
      await cmdThemes()
      break
    case 'render':
      if (!positionals[1]) throw new Error('Usage: cli.mjs render <file.md>')
      await cmdRender(positionals[1], flags, config)
      break
    case 'preview':
      if (!positionals[1]) throw new Error('Usage: cli.mjs preview <file.md>')
      await cmdPreview(positionals[1], flags, config)
      break
    case 'push':
      if (!positionals[1]) throw new Error('Usage: cli.mjs push <file.md>')
      await cmdPush(positionals[1], flags, config)
      break
    case 'drafts':
      await cmdDrafts(positionals[1] || 'list', positionals.slice(2), flags, config)
      break
    case 'materials':
      await cmdMaterials(positionals[1] || 'list', flags, config)
      break
    default:
      throw new Error(`Unknown command "${command}". Run with --help for usage.`)
  }
}

const isMainModule =
  Boolean(process.argv[1]) &&
  isSameFilePath(process.argv[1], fileURLToPath(import.meta.url))

if (isMainModule) {
  main().catch((err) => {
    const out = {
      ok: false,
      error: err?.message || String(err),
    }
    if (err?.errcode !== undefined) out.errcode = err.errcode
    if (err?.hint) out.hint = err.hint
    console.error(JSON.stringify(out, null, 2))
    process.exit(1)
  })
}
