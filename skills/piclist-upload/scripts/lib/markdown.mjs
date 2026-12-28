import fs from 'node:fs'
import path from 'node:path'

const IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.svg',
  '.bmp',
  '.ico',
  '.avif',
  '.heic',
])

const IGNORED_LINK_EXTENSIONS = new Set(['.md', '.markdown', '.mdx'])

export function isRemoteOrSpecialRef(ref) {
  const s = String(ref || '').trim()
  if (!s) return true
  if (s.startsWith('#') || s.startsWith('//')) return true
  return /^(https?:|data:|mailto:|tel:|javascript:|file:|obsidian:|t3-thread:)/i.test(
    s,
  )
}

export function safeDecodeUri(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function unescapeMarkdownPath(value) {
  return String(value || '').replace(/\\([()[\]<>\\ ])/g, '$1')
}

export function resolveLocalFile(rawRef, { baseDir, assetsDir } = {}) {
  const cleaned = String(rawRef || '')
    .trim()
    .replace(/^<|>$/g, '')
    .split('#')[0]
    .split('?')[0]
    .trim()

  if (!cleaned || isRemoteOrSpecialRef(cleaned)) {
    return null
  }

  const unescaped = unescapeMarkdownPath(cleaned)
  const decoded = safeDecodeUri(unescaped)
  const decodedRaw = safeDecodeUri(cleaned)
  const variants = []
  for (const v of [decoded, unescaped, decodedRaw, cleaned]) {
    if (v && !variants.includes(v)) {
      variants.push(v)
    }
  }

  const candidates = []
  for (const variant of variants) {
    if (path.isAbsolute(variant)) {
      candidates.push(path.normalize(variant))
    } else {
      if (baseDir) {
        candidates.push(path.resolve(baseDir, variant))
      }
      if (assetsDir) {
        candidates.push(path.resolve(assetsDir, variant))
        candidates.push(path.resolve(assetsDir, path.basename(variant)))
      }
    }
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate
    }
  }

  return null
}

function findFrontmatterRange(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!match) return null
  return {
    start: 0,
    end: match[0].length,
    innerStart: match[0].indexOf('\n') + 1,
    innerEnd: match[0].lastIndexOf('\n---'),
  }
}

function computeProtectedSpans(content, scanStart = 0) {
  const spans = []
  const len = content.length
  let i = scanStart

  // Line-based pass for CommonMark fenced code blocks
  while (i < len) {
    const lineEndIdx = content.indexOf('\n', i)
    const lineEnd = lineEndIdx === -1 ? len : lineEndIdx + 1
    const line = content.slice(i, lineEnd)
    const fenceMatch = line.match(/^[ \t]{0,3}(`{3,}|~{3,})(.*)$/)
    if (fenceMatch) {
      const markerChar = fenceMatch[1][0]
      const markerLen = fenceMatch[1].length
      const infoString = fenceMatch[2] || ''
      // Per CommonMark, backtick fence info strings cannot contain backticks
      // (so lines like "```code``` text" are inline code, not an unclosed fence).
      if (markerChar === '`' && infoString.includes('`')) {
        i = lineEnd
        continue
      }

      const blockStart = i
      let j = lineEnd
      let blockEnd = len
      while (j < len) {
        const nextEndIdx = content.indexOf('\n', j)
        const nextEnd = nextEndIdx === -1 ? len : nextEndIdx + 1
        const nextLine = content.slice(j, nextEnd)
        const closeMatch = nextLine.match(
          new RegExp(`^[ \\t]{0,3}${markerChar}{${markerLen},}[ \\t]*\\r?\\n?$`),
        )
        j = nextEnd
        if (closeMatch) {
          blockEnd = nextEnd
          break
        }
      }
      spans.push([blockStart, blockEnd])
      i = blockEnd
      continue
    }
    i = lineEnd
  }

  // Pass for inline code spans outside fenced code blocks (bounded by blank-line paragraph breaks)
  const isInFence = (pos) => spans.some(([s, e]) => pos >= s && pos < e)
  let k = scanStart
  while (k < len) {
    if (content[k] === '`' && !isInFence(k)) {
      let tickCount = 0
      while (k + tickCount < len && content[k + tickCount] === '`') {
        tickCount += 1
      }
      // Bound search to current paragraph (stop at blank line)
      const restSlice = content.slice(k + tickCount)
      const paraBreak = restSlice.search(/\r?\n[ \t]*\r?\n/)
      const searchEnd = paraBreak === -1 ? len : k + tickCount + paraBreak

      let searchPos = k + tickCount
      let matchedEnd = -1
      while (searchPos < searchEnd) {
        const idx = content.indexOf('`', searchPos)
        if (idx === -1 || idx >= searchEnd) break
        if (isInFence(idx)) break
        let run = 0
        while (idx + run < len && content[idx + run] === '`') {
          run += 1
        }
        if (run === tickCount) {
          matchedEnd = idx + run
          break
        }
        searchPos = idx + run
      }

      if (matchedEnd !== -1) {
        spans.push([k, matchedEnd])
        k = matchedEnd
        continue
      }
      k += tickCount
      continue
    }
    k += 1
  }

  spans.sort((a, b) => a[0] - b[0])
  return spans
}

function isProtected(pos, spans) {
  for (const [start, end] of spans) {
    if (pos < start) return false
    if (pos >= start && pos < end) return true
  }
  return false
}

function formatMarkdownUrl(url, wasAngleBracketed = false) {
  if (wasAngleBracketed || /[\s()<>]/.test(url)) {
    return `<${url}>`
  }
  return url
}

function parseMarkdownTarget(rawInside) {
  const trimmed = rawInside.trim()
  if (!trimmed) return null

  // Angle-bracket syntax: <path with spaces> "optional title"
  if (trimmed.startsWith('<')) {
    const close = trimmed.indexOf('>')
    if (close === -1) return null
    const rawTarget = trimmed.slice(1, close)
    const rest = trimmed.slice(close + 1)
    return {
      rawTarget,
      replaceRawWith: (url) => `${formatMarkdownUrl(url, true)}${rest}`,
    }
  }

  // Only split optional title when whitespace is followed by a valid title delimiter ("...", '...', (...))
  const titleMatch = trimmed.match(
    /^([\s\S]+?)(\s+(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^)\\])*\)))$/,
  )
  if (titleMatch) {
    const rawTarget = titleMatch[1].trimEnd()
    const rest = titleMatch[2]
    return {
      rawTarget,
      replaceRawWith: (url) => `${formatMarkdownUrl(url, false)}${rest}`,
    }
  }

  return {
    rawTarget: trimmed,
    replaceRawWith: (url) => formatMarkdownUrl(url, false),
  }
}

function scanFrontmatterCover(content, fmRange) {
  const occurrences = []
  const fmBody = content.slice(fmRange.innerStart, fmRange.innerEnd)
  const re = /^([ \t]*cover[ \t]*:[ \t]*)(["']?)([^\r\n]+?)\2[ \t]*$/gm
  let match
  while ((match = re.exec(fmBody)) !== null) {
    const fullStart = fmRange.innerStart + match.index
    const prefix = match[1]
    const quote = match[2]
    const rawTarget = match[3].trim()
    if (!rawTarget || rawTarget.startsWith('#')) continue
    occurrences.push({
      kind: 'frontmatter-cover',
      rawTarget,
      start: fullStart + prefix.length,
      end: fullStart + match[0].trimEnd().length,
      formatReplacement: (url) => `${quote}${url}${quote}`,
    })
  }
  return occurrences
}

function scanMarkdownLinksAndImagesRange(
  content,
  rangeStart,
  rangeEnd,
  protectedSpans,
  { includeLinks },
) {
  const occurrences = []
  let i = rangeStart

  while (i < rangeEnd) {
    if (isProtected(i, protectedSpans)) {
      i += 1
      continue
    }

    const isImage = content[i] === '!' && i + 1 < rangeEnd && content[i + 1] === '['
    const isLink = content[i] === '[' && (i === 0 || content[i - 1] !== '!')
    if (!isImage && !isLink) {
      i += 1
      continue
    }

    // Ignore Obsidian embeds ![[...]] here; handled by dedicated scanner
    if (isImage && i + 2 < rangeEnd && content[i + 2] === '[') {
      i += 3
      continue
    }

    const labelStart = isImage ? i + 2 : i + 1
    let j = labelStart
    let bracketDepth = 1
    while (j < rangeEnd && bracketDepth > 0) {
      if (content[j] === '\\') {
        j += 2
        continue
      }
      if (content[j] === '[') bracketDepth += 1
      else if (content[j] === ']') bracketDepth -= 1
      j += 1
    }
    if (bracketDepth !== 0 || j >= rangeEnd || content[j] !== '(') {
      i += 1
      continue
    }

    const labelEnd = j - 1
    const parenStart = j + 1
    let k = parenStart
    let parenDepth = 1
    while (k < rangeEnd && parenDepth > 0) {
      if (content[k] === '\\') {
        k += 2
        continue
      }
      if (content[k] === '\n') {
        parenDepth = -1
        break
      }
      if (content[k] === '(') parenDepth += 1
      else if (content[k] === ')') parenDepth -= 1
      k += 1
    }
    if (parenDepth !== 0) {
      i += 1
      continue
    }

    // Always inspect inside link labels so linked images like [![alt](./a.png)](https://...) are never missed.
    if (isLink && labelEnd > labelStart) {
      occurrences.push(
        ...scanMarkdownLinksAndImagesRange(
          content,
          labelStart,
          labelEnd,
          protectedSpans,
          { includeLinks },
        ),
      )
    }

    if (isImage || includeLinks) {
      const inside = content.slice(parenStart, k - 1)
      const parsed = parseMarkdownTarget(inside)
      if (parsed && parsed.rawTarget) {
        const ext = path
          .extname(parsed.rawTarget.split('#')[0].split('?')[0])
          .toLowerCase()
        if (!isLink || (ext && !IGNORED_LINK_EXTENSIONS.has(ext))) {
          occurrences.push({
            kind: isImage ? 'markdown-image' : 'markdown-link',
            rawTarget: parsed.rawTarget,
            start: parenStart,
            end: k - 1,
            formatReplacement: (url) => parsed.replaceRawWith(url),
          })
        }
      }
    }

    i = k
  }

  return occurrences
}

function scanObsidianEmbeds(content, scanStart, protectedSpans) {
  const occurrences = []
  const re = /!\[\[([^\]\r\n]+)\]\]/g
  re.lastIndex = scanStart
  let match
  while ((match = re.exec(content)) !== null) {
    if (isProtected(match.index, protectedSpans)) continue
    const inner = match[1].trim()
    const [rawTargetPart, aliasPart = ''] = inner.split('|')
    const rawTarget = rawTargetPart.trim()
    const ext = path.extname(rawTarget.split('#')[0]).toLowerCase()
    if (!ext || IGNORED_LINK_EXTENSIONS.has(ext)) continue

    const isImg = IMAGE_EXTENSIONS.has(ext)
    const fallbackLabel = path.basename(rawTarget)
    const alias = aliasPart.trim()
    const label = alias && !/^\d+(x\d+)?$/i.test(alias) ? alias : fallbackLabel

    occurrences.push({
      kind: 'obsidian-embed',
      rawTarget,
      start: match.index,
      end: match.index + match[0].length,
      formatReplacement: (url) => {
        const safeUrl = formatMarkdownUrl(url, false)
        return isImg ? `![${label}](${safeUrl})` : `[${label}](${safeUrl})`
      },
    })
  }
  return occurrences
}

function scanHtmlMediaTags(content, scanStart, protectedSpans) {
  const occurrences = []
  const re = /<(?:img|video|audio|source)\b[^>]*?\s+src\s*=\s*(?:"([^"]+)"|'([^']+)')/gi
  re.lastIndex = scanStart
  let match
  while ((match = re.exec(content)) !== null) {
    if (isProtected(match.index, protectedSpans)) continue
    const rawTarget = match[1] ?? match[2] ?? ''
    if (!rawTarget) continue
    const quoteChar = match[1] !== undefined ? '"' : "'"
    const attrStart = match[0].lastIndexOf(`${quoteChar}${rawTarget}${quoteChar}`)
    if (attrStart === -1) continue
    const start = match.index + attrStart + 1
    const end = start + rawTarget.length

    occurrences.push({
      kind: 'html-media',
      rawTarget,
      start,
      end,
      formatReplacement: (url) => url,
    })
  }
  return occurrences
}

function dedupeNonOverlappingOccurrences(rawOccurrences) {
  // Sort by start ascending, then wider span first so outer Markdown target wins over nested HTML inside title
  const sorted = [...rawOccurrences].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start
    return b.end - a.end
  })
  const accepted = []
  let lastEnd = -1
  for (const occ of sorted) {
    if (occ.start < lastEnd) {
      continue
    }
    accepted.push(occ)
    lastEnd = occ.end
  }
  return accepted
}

export function scanMarkdownAssets(
  content,
  {
    baseDir,
    assetsDir,
    includeLinks = false,
    includeFrontmatterCover = true,
  } = {},
) {
  const fmRange = findFrontmatterRange(content)
  const scanStart = fmRange ? fmRange.end : 0
  const protectedSpans = computeProtectedSpans(content, scanStart)

  const rawOccurrences = []
  if (fmRange && includeFrontmatterCover) {
    rawOccurrences.push(...scanFrontmatterCover(content, fmRange))
  }
  rawOccurrences.push(
    ...scanMarkdownLinksAndImagesRange(
      content,
      scanStart,
      content.length,
      protectedSpans,
      { includeLinks },
    ),
  )
  rawOccurrences.push(...scanObsidianEmbeds(content, scanStart, protectedSpans))
  rawOccurrences.push(...scanHtmlMediaTags(content, scanStart, protectedSpans))

  const orderedOccurrences = dedupeNonOverlappingOccurrences(rawOccurrences)

  const localOccurrences = []
  const skippedRemote = []
  const missingLocal = []
  const invalidLocal = []
  const uniqueLocalFiles = new Map()

  for (const occ of orderedOccurrences) {
    if (isRemoteOrSpecialRef(occ.rawTarget)) {
      skippedRemote.push({ kind: occ.kind, rawTarget: occ.rawTarget })
      continue
    }

    const resolvedPath = resolveLocalFile(occ.rawTarget, { baseDir, assetsDir })
    if (!resolvedPath) {
      missingLocal.push({ kind: occ.kind, rawTarget: occ.rawTarget })
      continue
    }

    const stat = fs.statSync(resolvedPath)
    if (stat.size === 0) {
      invalidLocal.push({
        kind: occ.kind,
        rawTarget: occ.rawTarget,
        resolvedPath,
        reason: 'File is empty (0 bytes)',
      })
      continue
    }

    localOccurrences.push({
      ...occ,
      resolvedPath,
      sizeBytes: stat.size,
    })

    if (!uniqueLocalFiles.has(resolvedPath)) {
      uniqueLocalFiles.set(resolvedPath, {
        resolvedPath,
        filename: path.basename(resolvedPath),
        sizeBytes: stat.size,
        occurrenceCount: 0,
      })
    }
    uniqueLocalFiles.get(resolvedPath).occurrenceCount += 1
  }

  return {
    localOccurrences,
    uniqueLocalFiles: Array.from(uniqueLocalFiles.values()),
    missingLocal,
    invalidLocal,
    skippedRemote,
  }
}

export function applyAssetReplacements(content, localOccurrences, urlByFilePath) {
  const applicable = localOccurrences
    .filter((occ) => urlByFilePath.has(occ.resolvedPath))
    .sort((a, b) => b.start - a.start)

  let next = content
  let replacedCount = 0
  let prevStart = Number.POSITIVE_INFINITY

  for (const occ of applicable) {
    // Hard guard against overlapping span corruption
    if (occ.end > prevStart) {
      continue
    }
    const url = urlByFilePath.get(occ.resolvedPath)
    const replacement = occ.formatReplacement(url)
    next = next.slice(0, occ.start) + replacement + next.slice(occ.end)
    prevStart = occ.start
    replacedCount += 1
  }

  return {
    content: next,
    replacedCount,
  }
}
