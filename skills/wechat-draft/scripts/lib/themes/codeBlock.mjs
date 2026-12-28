import { css, escapeHtml, monoFont } from './shared.mjs'

/**
 * WeChat-friendly code block renderer without web-only copy buttons.
 * Preserves horizontal non-wrapping inside WeChat mobile editor.
 */
export function renderChromeCodeBlock(codeHtml, language, theme, chrome) {
  const light = Boolean(chrome.light)
  const dots = chrome.dots
    ? `<span style="${css({ display: 'inline-block', width: chrome.dotSize ?? '8px', height: chrome.dotSize ?? '8px', background: '#ff5f57', 'border-radius': '50%' })}">&nbsp;</span><span style="${css({ display: 'inline-block', width: chrome.dotSize ?? '8px', height: chrome.dotSize ?? '8px', background: '#febc2e', 'border-radius': '50%' })}">&nbsp;</span><span style="${css({ display: 'inline-block', width: chrome.dotSize ?? '8px', height: chrome.dotSize ?? '8px', background: '#28c840', 'border-radius': '50%' })}">&nbsp;</span>`
    : ''

  const nowrapLineStyle = css({
    display: 'inline !important',
    'white-space': 'nowrap !important',
    'word-break': 'keep-all !important',
    'overflow-wrap': 'normal !important',
  })

  let html = codeHtml.replace(
    /<span class="line">/g,
    `<span class="line" style="${nowrapLineStyle}">`,
  )
  html = `<span style="${css({
    display: 'inline-block !important',
    width: 'max-content !important',
    'min-width': '100%',
    'max-width': 'none !important',
    'white-space': 'pre !important',
    'word-break': 'keep-all !important',
    'overflow-wrap': 'normal !important',
  })}">${html}</span>`

  const langLabel = escapeHtml(language || 'text')

  return (
    `<section style="${css({
      margin: chrome.margin ?? '18px 0',
      background: theme.codeBackground,
      border: chrome.border ?? (light ? `1px solid ${theme.border}` : '0'),
      'border-radius': chrome.radius ?? theme.radius,
      overflow: 'hidden',
      'box-shadow': chrome.shadow ?? (light ? 'none' : theme.shadow),
    })}">` +
    `<section style="${css({
      display: 'flex',
      'align-items': 'center',
      gap: '6px',
      padding: chrome.headerPadding ?? (light ? '6px 14px' : '8px 14px'),
      background: chrome.headerBackground,
      'border-bottom': `1px solid ${light ? theme.border : 'rgba(255, 255, 255, 0.08)'}`,
    })}">${dots}<span style="${css({
      'margin-left': dots ? 'auto' : '0',
      color: chrome.languageColor,
      'font-family': monoFont,
      'font-size': chrome.languageSize ?? (light ? '10px' : '11px'),
      'letter-spacing': '0.06em',
      'text-transform': 'uppercase',
    })}">${langLabel}</span></section>` +
    `<pre style="${css({
      margin: '0',
      padding: chrome.prePadding ?? '14px 16px',
      color: chrome.codeColor,
      background: theme.codeBackground,
      overflow: 'auto',
      'font-family': monoFont,
      'font-size': chrome.preFontSize ?? '13px',
      'line-height': chrome.preLineHeight ?? '1.65',
    })}"><code style="${css({
      display: 'block',
      color: chrome.codeColor,
      'font-family': monoFont,
      'white-space': 'pre',
      'user-select': 'text',
      '-webkit-user-select': 'text',
    })}">${html}</code></pre></section>`
  )
}
