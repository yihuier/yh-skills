export const monoFont =
  "'SFMono-Regular', Consolas, Menlo, Monaco, 'Courier New', monospace"
export const serifFont =
  "'Iowan Old Style', 'Songti SC', 'Noto Serif SC', Georgia, serif"
export const warmSerifFont =
  "'PingFang SC', 'Hiragino Sans GB', 'STKaiti', 'Kaiti SC', serif"
export const articleFont =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif"

export function css(rules) {
  return Object.entries(rules)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `${key}: ${value}`)
    .join('; ')
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;')
}

export function renderToken(tokens, idx, options, _env, self) {
  return self.renderToken(tokens, idx, options)
}

export function setStyle(tokens, idx, style) {
  tokens[idx].attrSet('style', style)
}

export function defaultArticleStyle(theme, config, padding = '22px 0 44px') {
  return css({
    width: '100%',
    'max-width': '100%',
    'box-sizing': 'border-box',
    padding,
    color: theme.text,
    background: '#ffffff',
    'font-family': articleFont,
    'font-size': `${config.fontSize}px`,
    'line-height': `${config.lineHeight}`,
    'word-break': 'break-word',
    'overflow-wrap': 'break-word',
  })
}
