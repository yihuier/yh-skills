import { renderChromeCodeBlock } from './codeBlock.mjs'
import { css, defaultArticleStyle, monoFont, serifFont } from './shared.mjs'

const preset = {
  id: 'editorial-column',
  name: '杂志专栏',
  description: '编辑感纸本留白、衬线标题、砖红强调，适合深度长文与专栏叙事。',
  text: '#3a3632',
  muted: '#7a746c',
  background: '#ffffff',
  surface: '#ffffff',
  surfaceStrong: '#f0ebe4',
  accent: '#b84a3a',
  border: '#e5ddd3',
  heading: '#2c2825',
  radius: '4px',
  codeBackground: '#2c2825',
  quoteBackground: '#f5f0ea',
  shadow: '0 12px 36px rgba(44, 40, 37, 0.08)',
  defaults: {
    fontSize: 16,
    lineHeight: 1.82,
  },
}

const rules = {
  getArticleStyle: defaultArticleStyle,
  headingStyle: (level, theme) => {
    if (level === 1) {
      return css({
        margin: '0 0 8px',
        padding: '0 0 16px',
        color: theme.heading,
        'font-family': serifFont,
        'font-size': '26px',
        'font-weight': '600',
        'line-height': '1.3',
        'border-bottom': `2px solid ${theme.heading}`,
      })
    }
    if (level === 2) {
      return css({
        margin: '38px 0 14px',
        padding: '12px 0 0',
        color: theme.heading,
        'font-family': serifFont,
        'font-size': '21px',
        'font-weight': '600',
        'line-height': '1.4',
        'border-top': `1px solid ${theme.border}`,
      })
    }
    if (level === 3) {
      return css({
        margin: '28px 0 10px',
        padding: '0 0 0 12px',
        color: theme.heading,
        'font-family': serifFont,
        'font-size': '18px',
        'font-weight': '600',
        'line-height': '1.4',
        'border-left': `3px solid ${theme.accent}`,
      })
    }
    return css({
      margin: '22px 0 8px',
      color: theme.muted,
      'font-size': '12px',
      'font-weight': '600',
      'line-height': '1.5',
      'letter-spacing': '0.08em',
    })
  },
  headingDecorations: (level, theme) => {
    if (level === 2) {
      return {
        prefix: `<span style="${css({
          display: 'block',
          margin: '0 0 8px',
          color: theme.accent,
          'font-family': monoFont,
          'font-size': '10px',
          'font-weight': '500',
          'letter-spacing': '0.1em',
          'line-height': '1.2',
        })}">SECTION</span>`,
        suffix: '',
      }
    }
    return { prefix: '', suffix: '' }
  },
  paragraphStyle: ({ theme, config }) => ({
    margin: '0 0 18px',
    color: theme.text,
    'font-size': `${config.fontSize}px`,
    'line-height': `${config.lineHeight}`,
    'letter-spacing': '0',
  }),
  quoteStyle: (theme) => ({
    margin: '24px 0',
    padding: '20px 22px 20px 28px',
    background: theme.quoteBackground,
    border: '0',
    'border-radius': '0',
    color: theme.heading,
    'font-family': serifFont,
    'font-size': '17px',
    'font-style': 'italic',
    'line-height': '1.7',
  }),
  quoteLabel: (theme) =>
    `<span style="${css({
      display: 'block',
      height: '28px',
      color: theme.accent,
      'font-family': serifFont,
      'font-size': '42px',
      'font-style': 'normal',
      'line-height': '1',
      opacity: '0.4',
    })}">“</span>`,
  listItem: ({ theme, depth, ordered, number }) => ({
    itemStyle: {
      margin: '0 0 6px',
      padding: '10px 14px',
      background: depth > 1 ? theme.quoteBackground : theme.surface,
      'box-shadow': `inset ${depth > 1 ? '2px' : '3px'} 0 0 ${depth > 1 ? theme.border : theme.accent}`,
    },
    paragraphPadding: ordered ? '24px' : '4px',
    marker: ordered ? String(number).padStart(2, '0') : '',
    markerStyle: {
      display: 'inline-block',
      width: '18px',
      'margin-left': '-24px',
      'margin-right': '6px',
      color: theme.accent,
      'font-family': serifFont,
      'font-size': '14px',
      'font-weight': '600',
      'line-height': 'inherit',
      'text-align': 'left',
      'vertical-align': 'baseline',
    },
  }),
  strongStyle: (theme) => ({
    color: theme.heading,
    'font-weight': '650',
    background:
      'linear-gradient(180deg, transparent 62%, rgba(184, 74, 58, 0.18) 62%)',
  }),
  emStyle: (theme) => ({
    color: theme.muted,
    'font-family': serifFont,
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
      codeColor: '#e8e4df',
      headerBackground: 'rgba(0, 0, 0, 0.15)',
      languageColor: 'rgba(255, 255, 255, 0.5)',
    }),
  hr: (theme) =>
    `<p style="${css({
      margin: '32px 0',
      color: theme.muted,
      'text-align': 'center',
      'font-family': monoFont,
      'font-size': '11px',
      'letter-spacing': '0.12em',
    })}">— ◆ —</p>`,
  linkTextStyle: (theme) => ({
    color: theme.accent,
    'text-decoration': 'none',
    'border-bottom': `1px solid ${theme.accent}`,
    'padding-bottom': '2px',
    'word-break': 'break-all',
  }),
  imageStyle: () => ({
    display: 'block',
    'max-width': '100%',
    height: 'auto',
    margin: '18px auto',
    'border-radius': '0',
    border: '0',
    'box-shadow': 'none',
  }),
  tableOpenStyle: (theme) => ({
    width: '100%',
    margin: '20px 0',
    color: theme.text,
    background: theme.surface,
    border: '0',
    'border-collapse': 'collapse',
    'border-spacing': '0',
    'font-size': '14px',
  }),
  thStyle: (theme) => ({
    padding: '10px 12px',
    color: theme.heading,
    background: theme.surfaceStrong,
    border: `1px solid ${theme.border}`,
    'font-family': serifFont,
    'font-weight': '600',
    'text-align': 'left',
  }),
  tdStyle: (theme, tableRowIndex) => ({
    padding: '10px 12px',
    background: tableRowIndex % 2 === 0 ? theme.quoteBackground : '#ffffff',
    border: `1px solid ${theme.border}`,
    'text-align': 'left',
  }),
}

export const editorialTheme = {
  preset,
  useDarkCodeHighlight: true,
  rules,
}
