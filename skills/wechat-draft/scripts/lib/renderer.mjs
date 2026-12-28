import MarkdownIt from 'markdown-it'
import sanitizeHtml from 'sanitize-html'
import { normalizeObsidianImages } from './frontmatter.mjs'
import { bindDesignThemeRules } from './themes/bind.mjs'
import { DEFAULT_THEME_ID, getThemeModule } from './themes/index.mjs'
import { escapeHtml } from './themes/shared.mjs'

let shikiCodeToHtmlPromise = null

function loadCodeToHtml() {
  shikiCodeToHtmlPromise ??= import('shiki').then(({ codeToHtml }) => codeToHtml)
  return shikiCodeToHtmlPromise
}

const codeKey = (code, language) => `${language}\u0000${code}`

function extractCodeInnerHtml(html) {
  const match = html.match(/<code[^>]*>([\s\S]*)<\/code>/)
  return match?.[1] ?? escapeHtml(html)
}

async function highlightFenceTokens(tokens, useDarkCodeHighlight) {
  const fenceJobs = []
  const highlighted = new Map()

  const seen = new Set()
  for (const token of tokens) {
    if (token.type !== 'fence') continue
    const language = token.info.trim().split(/\s+/)[0] || 'text'
    const code = token.content ?? ''
    const key = codeKey(code, language)
    if (seen.has(key)) continue
    seen.add(key)
    fenceJobs.push({ key, code, language })
  }

  if (fenceJobs.length === 0) {
    return highlighted
  }

  const codeToHtml = await loadCodeToHtml()
  const shikiTheme = useDarkCodeHighlight ? 'github-dark' : 'github-light'

  await Promise.all(
    fenceJobs.map(async ({ key, code, language }) => {
      try {
        const html = await codeToHtml(code, {
          lang: language,
          theme: shikiTheme,
        })
        highlighted.set(key, extractCodeInnerHtml(html))
      } catch {
        highlighted.set(key, escapeHtml(code))
      }
    }),
  )

  return highlighted
}

function collectImageTokens(tokens, result = []) {
  for (const token of tokens) {
    if (token.type === 'image') {
      result.push(token)
    }
    if (Array.isArray(token.children) && token.children.length > 0) {
      collectImageTokens(token.children, result)
    }
  }
  return result
}

async function resolveImageTokens(tokens, imageResolver) {
  if (!imageResolver) return
  const imageTokens = collectImageTokens(tokens)
  const cache = new Map()

  for (const token of imageTokens) {
    const rawSrc = token.attrGet('src') ?? ''
    if (!rawSrc) continue
    let resolved
    if (cache.has(rawSrc)) {
      resolved = cache.get(rawSrc)
    } else {
      resolved = await imageResolver(rawSrc, token.content || '')
      cache.set(rawSrc, resolved)
    }
    if (typeof resolved === 'string' && resolved !== rawSrc) {
      token.attrSet('src', resolved)
    }
  }
}

export async function renderWechatHtml(
  markdown,
  {
    themeId = DEFAULT_THEME_ID,
    fontSize,
    lineHeight,
    allowDataImages = false,
    imageResolver,
  } = {},
) {
  const themeModule = getThemeModule(themeId)
  const theme = themeModule.preset
  const config = {
    fontSize: Number(fontSize) || theme.defaults.fontSize,
    lineHeight: Number(lineHeight) || theme.defaults.lineHeight,
  }

  const normalizedMarkdown = normalizeObsidianImages(String(markdown || ''))

  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: false,
  })

  const env = {}
  const tokens = md.parse(normalizedMarkdown, env)

  const [highlightedCode] = await Promise.all([
    highlightFenceTokens(tokens, themeModule.useDarkCodeHighlight),
    resolveImageTokens(tokens, imageResolver),
  ])

  bindDesignThemeRules(
    md,
    theme,
    config,
    highlightedCode,
    codeKey,
    themeModule.rules,
  )

  const bodyHtml = md.renderer.render(tokens, md.options, env)
  const articleStyle = themeModule.rules.getArticleStyle(theme, config)
  const rawArticle = `<section style="${articleStyle}">${bodyHtml}</section>`

  const sanitized = sanitizeHtml(rawArticle, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat([
      'img',
      'section',
      'span',
      'figure',
      'figcaption',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ]),
    allowedAttributes: {
      ...sanitizeHtml.defaults.allowedAttributes,
      '*': ['style', 'class'],
      a: ['href', 'name', 'target', 'rel', 'style', 'class', 'title'],
      img: ['src', 'alt', 'title', 'style', 'width', 'height', 'class'],
      code: ['style', 'class'],
      pre: ['style', 'class'],
      section: ['style', 'class'],
      span: ['style', 'class'],
      table: ['style', 'class'],
      th: ['style', 'class'],
      td: ['style', 'class'],
      tr: ['style', 'class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: allowDataImages ? ['http', 'https', 'data'] : ['http', 'https'],
    },
  })

  return {
    html: sanitized,
    theme: {
      id: theme.id,
      name: theme.name,
      description: theme.description,
    },
    config,
  }
}
