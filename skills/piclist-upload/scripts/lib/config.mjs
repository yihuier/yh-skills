import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_PICLIST_URL = 'http://127.0.0.1:36677'
export const DEFAULT_TRANSPORT = 'auto'
export const DEFAULT_TIMEOUT_MS = 120000

const VALID_TRANSPORTS = new Set(['auto', 'json', 'multipart'])

export function getSkillDir() {
  const here = path.dirname(fileURLToPath(import.meta.url))
  return path.resolve(here, '..', '..')
}

export function getDefaultConfigPath({
  platform = process.platform,
  env = process.env,
  homedir = os.homedir(),
} = {}) {
  if (env.XDG_CONFIG_HOME) {
    return path.join(env.XDG_CONFIG_HOME, 'piclist-upload', 'config.env')
  }
  if (platform === 'win32' && env.APPDATA) {
    return path.join(env.APPDATA, 'piclist-upload', 'config.env')
  }
  return path.join(homedir, '.config', 'piclist-upload', 'config.env')
}

export function getDefaultConfigCandidates({
  skillDir = getSkillDir(),
  platform = process.platform,
  env = process.env,
  homedir = os.homedir(),
} = {}) {
  const candidates = []
  const pushUnique = (p) => {
    if (!p) return
    const resolved = path.resolve(p)
    if (!candidates.includes(resolved)) {
      candidates.push(resolved)
    }
  }

  // 1. Self-contained config inside skill directory
  if (skillDir) {
    pushUnique(path.join(skillDir, 'config.env'))
  }

  // 2. Global default config path (matches init --global on every platform)
  pushUnique(getDefaultConfigPath({ platform, env, homedir }))

  // 3. Fallback global config locations
  const xdgBase = env.XDG_CONFIG_HOME || path.join(homedir, '.config')
  pushUnique(path.join(xdgBase, 'piclist-upload', 'config.env'))

  if (platform === 'win32' && env.APPDATA) {
    pushUnique(path.join(env.APPDATA, 'piclist-upload', 'config.env'))
  }

  return candidates
}

export function parseEnvContent(content) {
  const result = {}
  const lines = String(content || '').split(/\r?\n/)
  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const normalized = line.startsWith('export ') ? line.slice(7).trim() : line
    const eq = normalized.indexOf('=')
    if (eq <= 0) continue
    const key = normalized.slice(0, eq).trim()
    let val = normalized.slice(eq + 1).trim()
    if (
      val.length >= 2 &&
      ((val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'")))
    ) {
      val = val.slice(1, -1)
    }
    if (key) {
      result[key] = val
    }
  }
  return result
}

function redactRawUrlInput(raw) {
  return String(raw || '').replace(/([?&]key=)[^&\s"']+/gi, '$1***')
}

export function normalizePiclistEndpoints(rawUrl) {
  const input = String(rawUrl || DEFAULT_PICLIST_URL).trim()
  let parsed
  try {
    parsed = new URL(input)
  } catch {
    throw new Error(`Invalid PICLIST_URL: "${redactRawUrlInput(input)}"`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(
      `Invalid PICLIST_URL protocol "${parsed.protocol}". Expected http: or https:.`,
    )
  }

  const queryParams = Object.fromEntries(parsed.searchParams.entries())
  const pathname = parsed.pathname.replace(/\/+$/, '')

  let basePathname = pathname
  let uploadPathname = pathname
  if (pathname.endsWith('/upload')) {
    basePathname = pathname.slice(0, -'/upload'.length)
  } else {
    uploadPathname = `${pathname}/upload`
  }

  const origin = parsed.origin
  const baseUrl = `${origin}${basePathname}`
  const uploadUrl = `${origin}${uploadPathname}`
  const heartbeatUrl = `${origin}${basePathname}/heartbeat`

  return {
    origin,
    hostname: parsed.hostname,
    baseUrl,
    uploadUrl,
    heartbeatUrl,
    embeddedQuery: queryParams,
  }
}

export function isLoopbackHostname(hostname) {
  const normalized = String(hostname || '')
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '::1' ||
    normalized.startsWith('127.')
  )
}

export function parseTimeoutMs(raw, fallback = DEFAULT_TIMEOUT_MS) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return fallback
  }
  const str = String(raw).trim()
  if (!/^\d+$/.test(str)) {
    throw new Error(`Invalid timeoutMs "${raw}". Expected a positive integer.`)
  }
  const value = Number.parseInt(str, 10)
  if (value < 1000) {
    throw new Error(`Invalid timeoutMs "${raw}". Must be at least 1000 ms.`)
  }
  return value
}

export function loadConfig({
  configPath,
  overrides = {},
  skillDir = getSkillDir(),
  env = process.env,
  platform = process.platform,
  homedir = os.homedir(),
} = {}) {
  const explicitConfigPath = configPath || env.PICLIST_UPLOAD_CONFIG || ''
  const searchedPaths = explicitConfigPath
    ? [path.resolve(explicitConfigPath)]
    : getDefaultConfigCandidates({ skillDir, platform, env, homedir })

  let resolvedConfigPath = searchedPaths[0]
  let fileEnv = {}
  let configFileExists = false

  if (explicitConfigPath) {
    if (!fs.existsSync(resolvedConfigPath)) {
      throw new Error(`Config file not found: ${resolvedConfigPath}`)
    }
    configFileExists = true
    fileEnv = parseEnvContent(fs.readFileSync(resolvedConfigPath, 'utf8'))
  } else {
    const found = searchedPaths.find((candidate) => fs.existsSync(candidate))
    if (found) {
      resolvedConfigPath = found
      configFileExists = true
      fileEnv = parseEnvContent(fs.readFileSync(found, 'utf8'))
    } else {
      resolvedConfigPath = getDefaultConfigPath({ platform, env, homedir })
    }
  }

  // Track source precedence (3=CLI override, 2=env, 1=config.env, 0=default)
  const pickWithRank = (key, fallback = '') => {
    if (overrides[key] !== undefined && overrides[key] !== '') {
      return { value: String(overrides[key]), rank: 3 }
    }
    if (env[key] !== undefined && env[key] !== '') {
      return { value: String(env[key]), rank: 2 }
    }
    if (fileEnv[key] !== undefined && fileEnv[key] !== '') {
      return { value: String(fileEnv[key]), rank: 1 }
    }
    return { value: fallback, rank: 0 }
  }

  const pick = (key, fallback = '') => pickWithRank(key, fallback).value

  const urlEntry = pickWithRank('PICLIST_URL', DEFAULT_PICLIST_URL)
  const endpoints = normalizePiclistEndpoints(urlEntry.value)

  // Embedded query params inside PICLIST_URL inherit PICLIST_URL's precedence tier,
  // while an explicit flag/env/file entry at the same or higher tier still wins.
  const pickWithUrlQuery = (envKey, queryParam) => {
    const direct = pickWithRank(envKey, '')
    const embeddedVal = endpoints.embeddedQuery[queryParam] || ''
    if (embeddedVal && urlEntry.rank > direct.rank) {
      return embeddedVal
    }
    if (direct.value) {
      return direct.value
    }
    return embeddedVal
  }

  const key = pickWithUrlQuery('PICLIST_KEY', 'key')
  const picbed = pickWithUrlQuery('PICLIST_PICBED', 'picbed')
  const configName = pickWithUrlQuery('PICLIST_CONFIG_NAME', 'configName')

  const transport = pick('PICLIST_TRANSPORT', DEFAULT_TRANSPORT).toLowerCase()
  if (!VALID_TRANSPORTS.has(transport)) {
    throw new Error(
      `Invalid PICLIST_TRANSPORT "${transport}". Expected one of: auto, json, multipart.`,
    )
  }

  const effectiveTransport =
    transport === 'auto'
      ? isLoopbackHostname(endpoints.hostname)
        ? 'json'
        : 'multipart'
      : transport

  const timeoutMs = parseTimeoutMs(pick('PICLIST_TIMEOUT_MS', ''), DEFAULT_TIMEOUT_MS)

  return {
    configPath: resolvedConfigPath,
    configFileExists,
    searchedPaths,
    baseUrl: endpoints.baseUrl,
    uploadUrl: endpoints.uploadUrl,
    heartbeatUrl: endpoints.heartbeatUrl,
    hostname: endpoints.hostname,
    key,
    picbed,
    configName,
    transport,
    effectiveTransport,
    timeoutMs,
  }
}

export function summarizeConfig(cfg) {
  return {
    configPath: cfg.configPath,
    configFileExists: cfg.configFileExists,
    searchedPaths: cfg.searchedPaths,
    baseUrl: cfg.baseUrl,
    uploadUrl: cfg.uploadUrl,
    heartbeatUrl: cfg.heartbeatUrl,
    transport: cfg.transport,
    effectiveTransport: cfg.effectiveTransport,
    timeoutMs: cfg.timeoutMs,
    picbed: cfg.picbed || null,
    configName: cfg.configName || null,
    key: cfg.key ? `configured (length: ${cfg.key.length})` : 'not set',
  }
}
