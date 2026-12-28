import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DEFAULT_THEME_ID } from './themes/index.mjs'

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
    return path.join(env.XDG_CONFIG_HOME, 'wechat-draft', 'config.env')
  }
  if (platform === 'win32' && env.APPDATA) {
    return path.join(env.APPDATA, 'wechat-draft', 'config.env')
  }
  return path.join(homedir, '.config', 'wechat-draft', 'config.env')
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

  // 1. Self-contained config inside the skill directory
  if (skillDir) {
    pushUnique(path.join(skillDir, 'config.env'))
  }

  // 2. XDG / ~/.config/wechat-draft/config.env
  const xdgBase = env.XDG_CONFIG_HOME || path.join(homedir, '.config')
  pushUnique(path.join(xdgBase, 'wechat-draft', 'config.env'))

  // 3. Windows %APPDATA%\wechat-draft\config.env fallback
  if (platform === 'win32' && env.APPDATA) {
    pushUnique(path.join(env.APPDATA, 'wechat-draft', 'config.env'))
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
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (key) {
      result[key] = val
    }
  }
  return result
}

export function loadConfig({
  configPath,
  overrides = {},
  skillDir = getSkillDir(),
  env = process.env,
  platform = process.platform,
  homedir = os.homedir(),
} = {}) {
  const explicitConfigPath = configPath || env.WECHAT_DRAFT_CONFIG || ''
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

  const pick = (key, fallback = '') => {
    if (overrides[key] !== undefined && overrides[key] !== '') {
      return String(overrides[key])
    }
    if (env[key] !== undefined && env[key] !== '') {
      return String(env[key])
    }
    if (fileEnv[key] !== undefined && fileEnv[key] !== '') {
      return String(fileEnv[key])
    }
    return fallback
  }

  const relayUrl = pick('WECHAT_RELAY_URL').replace(/\/+$/, '')
  const relayToken = pick('WECHAT_RELAY_TOKEN')
  const appId = pick('WECHAT_APPID')
  const appSecret = pick('WECHAT_APPSECRET')
  const defaultTheme = pick('WECHAT_DEFAULT_THEME', DEFAULT_THEME_ID)
  const defaultAuthor = pick('WECHAT_DEFAULT_AUTHOR', '')
  const explicitMode = pick('WECHAT_MODE', '').toLowerCase()

  let mode = explicitMode
  if (!mode) {
    if (relayUrl && relayToken) {
      mode = 'relay'
    } else if (appId && appSecret) {
      mode = 'direct'
    } else {
      mode = 'preview'
    }
  }

  if (!['preview', 'relay', 'direct'].includes(mode)) {
    throw new Error(
      `Invalid WECHAT_MODE "${mode}". Expected one of: preview, relay, direct.`,
    )
  }

  return {
    configPath: resolvedConfigPath,
    configFileExists,
    searchedPaths,
    mode,
    relayUrl,
    relayToken,
    appId,
    appSecret,
    defaultTheme,
    defaultAuthor,
  }
}

export function summarizeConfig(cfg) {
  const maskPresence = (val) =>
    val ? `configured (length: ${val.length})` : 'missing'

  return {
    configPath: cfg.configPath,
    configFileExists: cfg.configFileExists,
    searchedPaths: cfg.searchedPaths,
    mode: cfg.mode,
    defaultTheme: cfg.defaultTheme,
    defaultAuthor: cfg.defaultAuthor || null,
    relay: {
      url: cfg.relayUrl || null,
      token: maskPresence(cfg.relayToken),
    },
    direct: {
      appId: cfg.appId
        ? `${cfg.appId.slice(0, 4)}...${cfg.appId.slice(-2)}`
        : null,
      appSecret: maskPresence(cfg.appSecret),
    },
  }
}
