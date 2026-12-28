#!/usr/bin/env node
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  checkHealth,
  inspectLocalFile,
  redactUrl,
  uploadFile,
} from './lib/client.mjs'
import {
  getDefaultConfigPath,
  getSkillDir,
  loadConfig,
  summarizeConfig,
} from './lib/config.mjs'
import {
  applyAssetReplacements,
  scanMarkdownAssets,
} from './lib/markdown.mjs'

const BOOLEAN_FLAGS = new Set([
  'dry-run',
  'check-remote',
  'no-check-remote',
  'include-links',
  'no-frontmatter',
  'allow-missing',
  'partial',
  'local',
  'global',
  'force',
  'help',
])

const VALUE_FLAGS = new Set([
  'config',
  'url',
  'key',
  'picbed',
  'config-name',
  'transport',
  'timeout',
  'out',
  'assets-dir',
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
      if (inlineVal === undefined || inlineVal === 'true' || inlineVal === '1') {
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

function buildConfigOverrides(flags) {
  return {
    PICLIST_URL: flags.url,
    PICLIST_KEY: flags.key,
    PICLIST_PICBED: flags.picbed,
    PICLIST_CONFIG_NAME: flags['config-name'],
    PICLIST_TRANSPORT: flags.transport,
    PICLIST_TIMEOUT_MS: flags.timeout,
  }
}

function writeFileAtomic(targetPath, content) {
  const dir = path.dirname(targetPath)
  fs.mkdirSync(dir, { recursive: true })
  const tmpPath = path.join(
    dir,
    `.${path.basename(targetPath)}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`,
  )
  try {
    fs.writeFileSync(tmpPath, content, 'utf8')
    fs.renameSync(tmpPath, targetPath)
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath)
    } catch {
      // ignore cleanup error
    }
    throw err
  }
}

export function initConfigFile(flags, { skillDir = getSkillDir() } = {}) {
  if (flags.local && flags.global) {
    throw new Error('Cannot specify both --local and --global.')
  }
  const targetPath = flags.local
    ? path.join(skillDir, 'config.env')
    : getDefaultConfigPath()

  const templatePath = path.join(skillDir, 'config.env.example')
  if (!fs.existsSync(templatePath)) {
    throw new Error(`Template not found: ${templatePath}`)
  }

  if (fs.existsSync(targetPath) && !flags.force) {
    return {
      ok: true,
      created: false,
      configPath: targetPath,
      message: 'Config file already exists. Pass --force to overwrite.',
    }
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true })
  fs.copyFileSync(templatePath, targetPath)
  try {
    fs.chmodSync(targetPath, 0o600)
  } catch {
    // Best-effort permission restriction on non-POSIX platforms
  }

  return {
    ok: true,
    created: true,
    configPath: targetPath,
    message:
      'Created config.env from template. Edit it only if you need a custom URL, key, picbed, or configName.',
  }
}

export async function runDoctor(flags, config, { fetchImpl = fetch } = {}) {
  const shouldCheckRemote =
    flags['no-check-remote'] === true
      ? false
      : flags['check-remote'] === false
        ? false
        : true

  const result = {
    ok: true,
    nodeVersion: process.version,
    config: summarizeConfig(config),
    serverHealth: null,
  }

  if (shouldCheckRemote) {
    result.serverHealth = await checkHealth(config, { fetchImpl })
    if (!result.serverHealth.ok) {
      result.ok = false
    }
  }

  return result
}

export async function runUpload(filePaths, flags, config, { fetchImpl = fetch } = {}) {
  if (!Array.isArray(filePaths) || filePaths.length === 0) {
    throw new Error('Usage: upload <file1> [file2 ...] [--dry-run] [--picbed ...] [--config-name ...]')
  }

  const dryRun = Boolean(flags['dry-run'])
  const inspected = []
  const errors = []

  for (const rawPath of filePaths) {
    try {
      inspected.push(inspectLocalFile(rawPath))
    } catch (err) {
      errors.push({ file: rawPath, error: err?.message || String(err) })
    }
  }

  if (dryRun) {
    return {
      ok: errors.length === 0,
      dryRun: true,
      uploadUrl: redactUrl(config.uploadUrl),
      transport: config.effectiveTransport,
      picbed: config.picbed || null,
      configName: config.configName || null,
      files: inspected,
      errors,
    }
  }

  if (errors.length > 0) {
    return {
      ok: false,
      dryRun: false,
      uploaded: [],
      errors,
    }
  }

  const uploaded = []
  for (const meta of inspected) {
    try {
      const item = await uploadFile(meta.absPath, config, { fetchImpl })
      uploaded.push(item)
    } catch (err) {
      errors.push({
        file: meta.absPath,
        error: err?.message || String(err),
      })
    }
  }

  return {
    ok: errors.length === 0,
    dryRun: false,
    uploadUrl: redactUrl(config.uploadUrl),
    transport: config.effectiveTransport,
    picbed: config.picbed || null,
    configName: config.configName || null,
    uploaded,
    errors,
  }
}

export async function runRewrite(mdPath, flags, config, { fetchImpl = fetch } = {}) {
  if (!mdPath) {
    throw new Error('Usage: rewrite <article.md> [--dry-run] [--out <file>] [--include-links]')
  }

  const absMdPath = path.resolve(mdPath)
  if (!fs.existsSync(absMdPath)) {
    throw new Error(`Markdown file not found: ${absMdPath}`)
  }

  const originalContent = fs.readFileSync(absMdPath, 'utf8')
  const baseDir = path.dirname(absMdPath)
  const assetsDir = flags['assets-dir'] ? path.resolve(flags['assets-dir']) : undefined
  const includeLinks = Boolean(flags['include-links'])
  const includeFrontmatterCover = !flags['no-frontmatter']
  const dryRun = Boolean(flags['dry-run'])
  const allowMissing = Boolean(flags['allow-missing'])
  const partial = Boolean(flags.partial)
  const outPath = flags.out ? path.resolve(flags.out) : absMdPath

  const scan = scanMarkdownAssets(originalContent, {
    baseDir,
    assetsDir,
    includeLinks,
    includeFrontmatterCover,
  })

  if (dryRun) {
    const hasMissingBlocker = scan.missingLocal.length > 0 && !allowMissing
    const hasInvalidBlocker = scan.invalidLocal.length > 0
    return {
      ok: !hasMissingBlocker && !hasInvalidBlocker,
      dryRun: true,
      markdownPath: absMdPath,
      outputPath: outPath,
      uploadUrl: redactUrl(config.uploadUrl),
      transport: config.effectiveTransport,
      picbed: config.picbed || null,
      configName: config.configName || null,
      uniqueFileCount: scan.uniqueLocalFiles.length,
      occurrenceCount: scan.localOccurrences.length,
      files: scan.uniqueLocalFiles,
      missingLocal: scan.missingLocal,
      invalidLocal: scan.invalidLocal,
      skippedRemoteCount: scan.skippedRemote.length,
    }
  }

  if (scan.missingLocal.length > 0 && !allowMissing) {
    return {
      ok: false,
      dryRun: false,
      markdownPath: absMdPath,
      outputPath: outPath,
      wroteFile: false,
      error: `Found ${scan.missingLocal.length} missing local asset(s). Pass --allow-missing to proceed anyway.`,
      missingLocal: scan.missingLocal,
      invalidLocal: scan.invalidLocal,
      uploaded: [],
      errors: [],
    }
  }

  if (scan.invalidLocal.length > 0) {
    return {
      ok: false,
      dryRun: false,
      markdownPath: absMdPath,
      outputPath: outPath,
      wroteFile: false,
      error: `Found ${scan.invalidLocal.length} invalid local asset(s) (e.g. empty 0-byte file).`,
      missingLocal: scan.missingLocal,
      invalidLocal: scan.invalidLocal,
      uploaded: [],
      errors: [],
    }
  }

  if (scan.uniqueLocalFiles.length === 0) {
    if (outPath !== absMdPath) {
      writeFileAtomic(outPath, originalContent)
    }
    return {
      ok: true,
      dryRun: false,
      markdownPath: absMdPath,
      outputPath: outPath,
      wroteFile: outPath !== absMdPath,
      replacedCount: 0,
      uploaded: [],
      missingLocal: scan.missingLocal,
      invalidLocal: scan.invalidLocal,
      skippedRemoteCount: scan.skippedRemote.length,
      errors: [],
    }
  }

  const uploaded = []
  const errors = []
  const urlByFilePath = new Map()

  for (const item of scan.uniqueLocalFiles) {
    try {
      const res = await uploadFile(item.resolvedPath, config, { fetchImpl })
      uploaded.push(res)
      urlByFilePath.set(item.resolvedPath, res.url)
    } catch (err) {
      errors.push({
        file: item.resolvedPath,
        error: err?.message || String(err),
      })
    }
  }

  if (errors.length > 0 && !partial) {
    return {
      ok: false,
      dryRun: false,
      markdownPath: absMdPath,
      outputPath: outPath,
      wroteFile: false,
      error: `${errors.length} file(s) failed to upload; Markdown file was not modified. Pass --partial to write successful replacements.`,
      uploaded,
      errors,
      missingLocal: scan.missingLocal,
      invalidLocal: scan.invalidLocal,
    }
  }

  const { content: nextContent, replacedCount } = applyAssetReplacements(
    originalContent,
    scan.localOccurrences,
    urlByFilePath,
  )

  writeFileAtomic(outPath, nextContent)

  return {
    ok: errors.length === 0,
    dryRun: false,
    markdownPath: absMdPath,
    outputPath: outPath,
    wroteFile: true,
    replacedCount,
    uploaded,
    errors,
    missingLocal: scan.missingLocal,
    invalidLocal: scan.invalidLocal,
    skippedRemoteCount: scan.skippedRemote.length,
  }
}

function printHelp() {
  console.log(`piclist-upload CLI (zero-dependency Node.js >= 20)

Usage:
  node scripts/cli.mjs doctor [--no-check-remote] [--url <url>] [--key <key>]
  node scripts/cli.mjs init [--global | --local] [--force]
  node scripts/cli.mjs upload <file1> [file2 ...] [--dry-run] [--picbed <id>] [--config-name <name>] [--transport auto|json|multipart]
  node scripts/cli.mjs rewrite <article.md> [--dry-run] [--out <file>] [--assets-dir <dir>] [--include-links] [--no-frontmatter] [--allow-missing] [--partial]

Common options:
  --config <path>        Explicit config.env path
  --url <url>            PicList HTTP server URL (default: http://127.0.0.1:36677)
  --key <key>            Optional PicList Server Key
  --picbed <id>          Override uploader type (e.g. qiniu, github, aws-s3-plist)
  --config-name <name>   Override named uploader configuration
  --transport <mode>     auto | json | multipart
  --timeout <ms>         Upload request timeout in ms (default: 120000)
`)
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2))
  const [command, ...rest] = positionals

  if (!command || flags.help || command === 'help') {
    printHelp()
    return
  }

  if (command === 'init') {
    if (rest.length > 0) {
      throw new Error(`Unexpected argument(s) for init: ${rest.join(' ')}`)
    }
    const res = initConfigFile(flags)
    console.log(JSON.stringify(res, null, 2))
    return
  }

  const config = loadConfig({
    configPath: flags.config,
    overrides: buildConfigOverrides(flags),
  })

  if (command === 'doctor') {
    if (rest.length > 0) {
      throw new Error(`Unexpected argument(s) for doctor: ${rest.join(' ')}`)
    }
    const res = await runDoctor(flags, config)
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) process.exitCode = 1
    return
  }

  if (command === 'upload') {
    const res = await runUpload(rest, flags, config)
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) process.exitCode = 1
    return
  }

  if (command === 'rewrite') {
    if (rest.length !== 1) {
      throw new Error('Usage: rewrite <article.md> [options] (accepts exactly one Markdown file)')
    }
    const res = await runRewrite(rest[0], flags, config)
    console.log(JSON.stringify(res, null, 2))
    if (!res.ok) process.exitCode = 1
    return
  }

  throw new Error(`Unknown command: ${command}`)
}

function resolveRealPathSafe(target) {
  let resolved
  try {
    resolved =
      typeof fs.realpathSync.native === 'function'
        ? fs.realpathSync.native(target)
        : fs.realpathSync(target)
  } catch {
    resolved = path.resolve(target)
  }
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

const isDirectRun =
  Boolean(process.argv[1]) &&
  resolveRealPathSafe(process.argv[1]) ===
    resolveRealPathSafe(fileURLToPath(import.meta.url))

if (isDirectRun) {
  main().catch((err) => {
    console.error(
      JSON.stringify(
        {
          ok: false,
          error: err?.message || String(err),
        },
        null,
        2,
      ),
    )
    process.exit(1)
  })
}
