import { css, escapeHtml, renderToken, setStyle } from './shared.mjs'

export function bindDesignThemeRules(
  md,
  theme,
  config,
  highlightedCode,
  codeKey,
  rules,
) {
  let tableRowIndex = 0
  const headingSuffixes = []
  const defaultParagraphClose = md.renderer.rules.paragraph_close ?? renderToken

  md.renderer.rules.paragraph_open = (tokens, idx, options, env, self) => {
    const inQuote = (env.blockquoteDepth ?? 0) > 0
    const inList = (env.listStack?.length ?? 0) > 0
    const isLastQuoteParagraph =
      inQuote && tokens[idx + 3]?.type === 'blockquote_close'
    const activeListItem = env.listItemStack?.[env.listItemStack.length - 1]
    const paragraphStyle = rules.paragraphStyle({
      theme,
      config,
      inQuote,
      isLastQuoteParagraph,
      inList,
    })
    const quoteAwareStyle = inQuote
      ? {
          ...paragraphStyle,
          margin: isLastQuoteParagraph ? '0' : '0 0 10px',
        }
      : paragraphStyle

    if (inList && activeListItem) {
      const markerHtml = activeListItem.markerRendered
        ? ''
        : activeListItem.markerHtml
      const isFirstParagraph = !activeListItem.markerRendered
      activeListItem.markerRendered = true

      return `<p style="${css({
        ...quoteAwareStyle,
        margin: isFirstParagraph ? '0 0 8px' : '4px 0 8px',
        padding: `0 0 0 ${activeListItem.paragraphPadding}`,
      })}">${markerHtml}`
    }

    setStyle(tokens, idx, css(quoteAwareStyle))
    return renderToken(tokens, idx, options, env, self)
  }

  md.renderer.rules.paragraph_close = (tokens, idx, options, env, self) =>
    (env.listItemStack?.length ?? 0) > 0
      ? '</p>'
      : defaultParagraphClose(tokens, idx, options, env, self)

  let h2Count = 0
  md.renderer.rules.heading_open = (tokens, idx, options, env, self) => {
    const level = Number(tokens[idx].tag.slice(1)) || 2
    if (level === 2) h2Count += 1
    const decoration = rules.headingDecorations(level, theme, h2Count)
    headingSuffixes.push(decoration.suffix)
    setStyle(tokens, idx, rules.headingStyle(level, theme, config))
    return renderToken(tokens, idx, options, env, self) + decoration.prefix
  }

  md.renderer.rules.heading_close = (tokens, idx, options, env, self) =>
    `${headingSuffixes.pop() ?? ''}${renderToken(tokens, idx, options, env, self)}`

  md.renderer.rules.blockquote_open = (tokens, idx, options, env, self) => {
    env.blockquoteDepth = (env.blockquoteDepth ?? 0) + 1
    setStyle(tokens, idx, css(rules.quoteStyle(theme)))
    return renderToken(tokens, idx, options, env, self) + rules.quoteLabel(theme)
  }

  md.renderer.rules.blockquote_close = (tokens, idx, options, env, self) => {
    env.blockquoteDepth = Math.max((env.blockquoteDepth ?? 1) - 1, 0)
    return renderToken(tokens, idx, options, env, self)
  }

  const openList = (type) => (_tokens, _idx, _options, env) => {
    env.listStack ??= []
    env.listStack.push({ type, index: 0 })
    return `<section style="${css({
      margin: env.listStack.length > 1 ? '6px 0 4px' : '0 0 18px',
      padding: '0',
    })}">`
  }

  const closeList = (_tokens, _idx, _options, env) => {
    env.listStack?.pop()
    return '</section>'
  }

  md.renderer.rules.bullet_list_open = openList('bullet')
  md.renderer.rules.ordered_list_open = openList('ordered')
  md.renderer.rules.bullet_list_close = closeList
  md.renderer.rules.ordered_list_close = closeList

  md.renderer.rules.list_item_open = (_tokens, _idx, _options, env) => {
    const stack = env.listStack ?? []
    const active = stack[stack.length - 1]
    const depth = stack.length
    const ordered = active?.type === 'ordered'
    if (ordered && active) active.index += 1
    const layout = rules.listItem({
      theme,
      depth,
      ordered: Boolean(ordered),
      number: active?.index ?? 1,
    })

    env.listItemStack ??= []
    env.listItemStack.push({
      markerHtml: layout.marker
        ? `<span style="${css(layout.markerStyle)}">${layout.marker}</span>`
        : '',
      paragraphPadding: layout.paragraphPadding,
      markerRendered: false,
    })

    return `<section style="${css(layout.itemStyle)}">`
  }

  md.renderer.rules.list_item_close = (_tokens, _idx, _options, env) => {
    env.listItemStack?.pop()
    return '</section>'
  }

  md.renderer.rules.strong_open = () =>
    `<strong style="${css(rules.strongStyle(theme))}">`

  md.renderer.rules.em_open = () =>
    `<em style="${css(rules.emStyle(theme))}">`

  md.renderer.rules.code_inline = (tokens, idx) =>
    `<code style="${css(rules.codeInlineStyle(theme))}">${escapeHtml(tokens[idx].content)}</code>`

  md.renderer.rules.fence = (tokens, idx) => {
    const language = tokens[idx].info.trim().split(/\s+/)[0] || 'text'
    const rawCode = tokens[idx].content
    const highlighted =
      highlightedCode.get(codeKey(rawCode, language)) ?? escapeHtml(rawCode)
    return rules.renderCodeBlock(highlighted, rawCode, language, theme)
  }

  md.renderer.rules.code_block = (tokens, idx) => {
    const rawCode = tokens[idx].content
    return rules.renderCodeBlock(escapeHtml(rawCode), rawCode, 'text', theme)
  }

  md.renderer.rules.hr = () => rules.hr(theme)

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    tokens[idx].attrSet('target', '_blank')
    tokens[idx].attrSet('rel', 'noopener noreferrer')
    setStyle(
      tokens,
      idx,
      css({
        color: theme.accent,
        'text-decoration': 'none',
        'word-break': 'break-all',
      }),
    )
    return `${renderToken(tokens, idx, options, env, self)}<span style="${css(rules.linkTextStyle(theme))}">`
  }

  md.renderer.rules.link_close = (tokens, idx, options, env, self) =>
    `</span>${renderToken(tokens, idx, options, env, self)}`

  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const src = token.attrGet('src') ?? ''
    const title = token.attrGet('title')
    const alt = self.renderInlineAsText(token.children ?? [], options, env)
    return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${title ? ` title="${escapeHtml(title)}"` : ''} style="${css(rules.imageStyle(theme))}">`
  }

  md.renderer.rules.table_open = (tokens, idx, options, env, self) => {
    tableRowIndex = 0
    setStyle(tokens, idx, css(rules.tableOpenStyle(theme)))
    return renderToken(tokens, idx, options, env, self)
  }

  md.renderer.rules.tr_open = (tokens, idx, options, env, self) => {
    tableRowIndex += 1
    return renderToken(tokens, idx, options, env, self)
  }

  md.renderer.rules.th_open = (tokens, idx, options, env, self) => {
    setStyle(tokens, idx, css(rules.thStyle(theme)))
    return renderToken(tokens, idx, options, env, self)
  }

  md.renderer.rules.td_open = (tokens, idx, options, env, self) => {
    setStyle(tokens, idx, css(rules.tdStyle(theme, tableRowIndex)))
    return renderToken(tokens, idx, options, env, self)
  }
}
