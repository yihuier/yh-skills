import { renderChromeCodeBlock } from './codeBlock.mjs'
import { css, defaultArticleStyle, monoFont } from './shared.mjs'

const preset = {
  id: 'minimal-breath',
  name: '极简留白',
  description: '大量留白、单一蓝色强调、克制排版，长文阅读零干扰。',
  text: '#404040',
  muted: '#737373',
  background: '#ffffff',
  surface: '#ffffff',
  surfaceStrong: '#f5f5f5',
  accent: '#2563eb',
  border: '#e5e5e5',
  heading: '#171717',
  radius: '4px',
  codeBackground: '#f5f5f5',
  quoteBackground: '#ffffff',
  shadow: 'none',
  defaults: {
    fontSize: 16,
    lineHeight: 1.9,
  },
}

const rules = {
  getArticleStyle: (theme, config) =>
    defaultArticleStyle(theme, config, '28px 0 48px'),
  headingStyle: (level, theme) => {
    if (level === 1) {
      return css({
        margin: '0 0 28px',
        color: theme.heading,
        'font-size': '26px',
        'font-weight': '500',
        'line-height': '1.25',
      })
    }
    if (level === 2) {
      return css({
        margin: '44px 0 16px',
        color: theme.heading,
        'font-size': '20px',
        'font-weight': '600',
        'line-height': '1.4',
      })
    }
    if (level === 3) {
      return css({
        margin: '32px 0 12px',
        color: theme.heading,
        'font-size': '17px',
        'font-weight': '600',
        'line-height': '1.4',
      })
    }
    return css({
      margin: '24px 0 8px',
      color: theme.muted,
      'font-size': '14px',
      'font-weight': '500',
      'line-height': '1.5',
    })
  },
  headingDecorations: () => ({ prefix: '', suffix: '' }),
  paragraphStyle: ({ theme, config }) => ({
    margin: '0 0 18px',
    color: theme.text,
    'font-size': `${config.fontSize}px`,
    'line-height': `${config.lineHeight}`,
    'letter-spacing': '0',
  }),
  quoteStyle: (theme) => ({
    margin: '24px 0',
    padding: '0 0 0 16px',
    background: '#ffffff',
    'border-left': `2px solid ${theme.border}`,
    color: theme.muted,
    'font-size': '15px',
    'line-height': '1.75',
  }),
  quoteLabel: () => '',
  listItem: ({ theme, depth, ordered, number }) => {
    const paragraphPadding = ordered ? '28px' : '18px'
    const marker = ordered ? `${number}.` : depth > 1 ? '–' : '—'
    return {
      itemStyle: { margin: '0 0 6px', padding: '4px 0' },
      paragraphPadding,
      marker,
      markerStyle: {
        display: 'inline-block',
        width: ordered ? '20px' : '12px',
        'margin-left': ordered ? '-28px' : '-18px',
        'margin-right': ordered ? '8px' : '6px',
        color: theme.muted,
        'font-size': ordered ? '14px' : '12px',
        'line-height': 'inherit',
        'text-align': 'left',
        'vertical-align': 'baseline',
      },
    }
  },
  strongStyle: (theme) => ({
    color: theme.heading,
    'font-weight': '600',
  }),
  emStyle: (theme) => ({
    color: theme.muted,
    'font-style': 'italic',
  }),
  codeInlineStyle: (theme) => ({
    margin: '0 1px',
    padding: '2px 6px',
    color: theme.heading,
    background: theme.surfaceStrong,
    border: '0',
    'border-radius': '3px',
    'font-family': monoFont,
    'font-size': '0.88em',
  }),
  renderCodeBlock: (codeHtml, _rawCode, language, theme) =>
    renderChromeCodeBlock(codeHtml, language, theme, {
      light: true,
      codeColor: theme.heading,
      headerBackground: '#ffffff',
      languageColor: theme.muted,
      languageSize: '10px',
    }),
  hr: (theme) =>
    `<section style="${css({
      height: '1px',
      margin: '36px 0',
      background: theme.border,
      'font-size': '0',
      'line-height': '0',
    })}">&nbsp;</section>`,
  linkTextStyle: (theme) => ({
    color: theme.accent,
    'text-decoration': 'none',
    'border-bottom': `1px solid ${theme.accent}`,
    'padding-bottom': '1px',
    'word-break': 'break-all',
  }),
  imageStyle: () => ({
    display: 'block',
    'max-width': '100%',
    height: 'auto',
    margin: '24px auto',
    'border-radius': '0',
    border: '0',
    'box-shadow': 'none',
  }),
  tableOpenStyle: (theme) => ({
    width: '100%',
    margin: '20px 0',
    color: theme.text,
    background: '#ffffff',
    border: '0',
    'border-collapse': 'collapse',
    'border-spacing': '0',
    'font-size': '14px',
  }),
  thStyle: (theme) => ({
    padding: '10px 12px',
    color: theme.heading,
    background: '#ffffff',
    border: '0',
    'border-bottom': `2px solid ${theme.border}`,
    'font-weight': '600',
    'text-align': 'left',
  }),
  tdStyle: (theme) => ({
    padding: '10px 0',
    background: '#ffffff',
    border: '0',
    'border-bottom': `1px solid ${theme.border}`,
    'text-align': 'left',
  }),
}

export const minimalTheme = {
  preset,
  useDarkCodeHighlight: false,
  rules,
}
