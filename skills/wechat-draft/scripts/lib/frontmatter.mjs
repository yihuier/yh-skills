import fs from 'node:fs'
import path from 'node:path'

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/
const LEADING_H1_RE = /^([ \t]*\r?\n)*#[ \t]+(.+?)[ \t]*#*[ \t]*(?:\r?\n|$)/
const OBSIDIAN_IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i

function unquote(value) {
  const trimmed = value.trim()
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    const inner = trimmed.slice(1, -1)
    if (trimmed.startsWith('"')) {
      return inner
        .replace(/\\n/g, '\n')
        .replace(/\\"/g, '"')
        .replace(/\\\\/g, '\\')
    }
    return inner.replace(/''/g, "'")
  }
  return trimmed
}

function parseScalar(raw) {
  const trimmed = raw.trim()
  if (trimmed === '') return ''
  if (trimmed === 'true') return true
  if (trimmed === 'false') return false
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed)
  return unquote(trimmed)
}

export function parseFrontmatter(rawMarkdown) {
  const text = String(rawMarkdown || '').replace(/^\uFEFF/, '')
  const match = text.match(FRONTMATTER_RE)
  if (!match) {
    return { meta: {}, body: text }
  }

  const meta = {}
  const lines = match[1].split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const sep = line.indexOf(':')
    if (sep <= 0) continue
    const key = line.slice(0, sep).trim()
    const rawVal = line.slice(sep + 1)
    if (!key) continue
    meta[key] = parseScalar(rawVal)
  }

  return {
    meta,
    body: text.slice(match[0].length),
  }
}

export function extractLeadingH1(markdown, { strip = true } = {}) {
  const match = markdown.match(LEADING_H1_RE)
  if (!match) {
    return { title: '', body: markdown }
  }
  const title = match[2].trim()
  const body = strip
    ? markdown.slice(match[0].length).replace(/^\r?\n+/, '')
    : markdown
  return { title, body }
}

export function deriveDigest(markdown, maxLen = 110) {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/!\[\[[^\]]+\]\]/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

  if (!plain) return ''
  return plain.length > maxLen ? `${plain.slice(0, maxLen - 1)}…` : plain
}

function transformOutsideInlineCode(text, transformer) {
  let out = ''
  let i = 0
  let plainStart = 0

  while (i < text.length) {
    if (text[i] !== '`') {
      i += 1
      continue
    }
    let tickCount = 0
    while (i + tickCount < text.length && text[i + tickCount] === '`') {
      tickCount += 1
    }
    const delimiter = '`'.repeat(tickCount)
    const closeIdx = text.indexOf(delimiter, i + tickCount)
    if (closeIdx === -1) {
      i += tickCount
      continue
    }
    out += transformer(text.slice(plainStart, i))
    out += text.slice(i, closeIdx + tickCount)
    i = closeIdx + tickCount
    plainStart = i
  }

  if (plainStart < text.length) {
    out += transformer(text.slice(plainStart))
  }
  return out
}

/**
 * Splits markdown into code-fence and non-code-fence segments, and skips inline
 * backtick code spans so Obsidian image normalization never touches code examples.
 */
function transformOutsideCode(markdown, transformer) {
  const lines = String(markdown || '').split(/\r?\n/)
  const out = []
  let activeFence = null
  let buffer = []

  const flush = () => {
    if (buffer.length > 0) {
      out.push(transformOutsideInlineCode(buffer.join('\n'), transformer))
      buffer = []
    }
  }

  for (const line of lines) {
    const fenceMatch = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/)
    if (!activeFence) {
      if (fenceMatch) {
        flush()
        activeFence = { char: fenceMatch[1][0], len: fenceMatch[1].length }
        out.push(line)
      } else {
        buffer.push(line)
      }
    } else {
      out.push(line)
      if (
        fenceMatch &&
        fenceMatch[1][0] === activeFence.char &&
        fenceMatch[1].length >= activeFence.len &&
        line.trim().length === fenceMatch[1].length
      ) {
        activeFence = null
      }
    }
  }
  flush()
  return out.join('\n')
}

export function normalizeObsidianImages(markdown) {
  return transformOutsideCode(markdown, (chunk) =>
    chunk.replace(
      /!\[\[([^\]|]+?)(?:\|([^\]]*))?\]\]/g,
      (full, target, alias) => {
        const cleanTarget = target.trim()
        if (!OBSIDIAN_IMAGE_EXT_RE.test(cleanTarget)) {
          return full
        }
        const alt = (
          alias || path.basename(cleanTarget, path.extname(cleanTarget))
        ).trim()
        const wrapped = /[\s()<>]/.test(cleanTarget)
          ? `<${cleanTarget}>`
          : cleanTarget
        return `![${alt}](${wrapped})`
      },
    ),
  )
}

export function isRemoteUrl(src) {
  return /^https?:\/\//i.test(src)
}

export function isDataUri(src) {
  return /^data:/i.test(src)
}

export function isWechatHostedUrl(src) {
  try {
    const parsed = new URL(src)
    return (
      parsed.hostname.endsWith('.qpic.cn') ||
      parsed.hostname === 'mmbiz.qpic.cn' ||
      parsed.hostname === 'mmbiz.qlogo.cn'
    )
  } catch {
    return false
  }
}

export function resolveLocalAsset(rawRef, { baseDir, assetsDir } = {}) {
  if (!rawRef || isRemoteUrl(rawRef) || isDataUri(rawRef)) {
    return null
  }
  let cleaned = rawRef.trim()
  if (cleaned.startsWith('<') && cleaned.endsWith('>')) {
    cleaned = cleaned.slice(1, -1).trim()
  }
  try {
    cleaned = decodeURIComponent(cleaned)
  } catch {
    // Keep original if percent-encoding is malformed
  }

  const candidates = []
  if (path.isAbsolute(cleaned)) {
    candidates.push(cleaned)
  } else {
    if (baseDir) {
      candidates.push(path.resolve(baseDir, cleaned))
      candidates.push(path.resolve(baseDir, 'assets', cleaned))
      candidates.push(path.resolve(baseDir, 'images', cleaned))
    }
    if (assetsDir) {
      candidates.push(path.resolve(assetsDir, cleaned))
      candidates.push(path.resolve(assetsDir, path.basename(cleaned)))
    }
    candidates.push(path.resolve(process.cwd(), cleaned))
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }
  return null
}
