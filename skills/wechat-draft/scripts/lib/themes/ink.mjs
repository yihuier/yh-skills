import { renderChromeCodeBlock } from './codeBlock.mjs'
import { css, defaultArticleStyle, monoFont } from './shared.mjs'

const preset = {
  id: 'ink-code',
  name: '墨码 Tech',
  description: '工程感排版、深色终端代码块、步骤列表，代码教程首选。',
  text: '#2a3140',
  muted: '#64748b',
  background: '#ffffff',
  surface: '#ffffff',
  surfaceStrong: '#eef1f5',
  accent: '#2d8a5e',
  border: '#dde3ea',
  heading: '#1a2332',
  radius: '8px',
  codeBackground: '#1a2332',
  quoteBackground: '#eef8f2',
  shadow: '0 8px 24px rgba(26, 35, 50, 0.1)',
  defaults: {
    fontSize: 15,
    lineHeight: 1.78,
  },
}

const rules = {
  getArticleStyle: defaultArticleStyle,
  headingStyle: (level, theme) => {
    if (level === 1) {
      return css({
        margin: '0 0 18px',
        padding: '0 0 12px',
        color: theme.heading,
        'font-size': '22px',
        'font-weight': '700',
        'line-height': '1.35',
        'border-bottom': `2px solid ${theme.accent}`,
      })
    }
    if (level === 2) {
      return css({
        margin: '32px 0 14px',
        color: theme.heading,
        'font-family': monoFont,
        'font-size': '16px',
        'font-weight': '600',
        'line-height': '1.45',
      })
    }
    if (level === 3) {
      return css({
        margin: '24px 0 10px',
        color: theme.heading,
        'font-family': monoFont,
        'font-size': '15px',
        'font-weight': '600',
        'line-height': '1.45',
      })
    }
    return css({
      margin: '20px 0 8px',
      color: theme.muted,
      'font-family': monoFont,
      'font-size': '13px',
      'font-weight': '500',
      'line-height': '1.5',
    })
  },
  headingDecorations: (level, theme) => {
    const mark =
      level === 1 ? '// ' : level === 2 ? '[ ' : level === 3 ? '# ' : '## '
    const suffix =
      level === 2
        ? `<span style="${css({ color: theme.muted, 'font-weight': '400' })}"> ]</span>`
        : ''
    return {
      prefix: `<span style="${css({
        color: level === 4 ? theme.border : theme.accent,
        'font-family': monoFont,
        'font-size': level === 1 ? '0.75em' : '1em',
        'font-weight': '500',
      })}">${mark}</span>`,
      suffix,
    }
  },
  paragraphStyle: ({ theme, config }) => ({
    margin: '0 0 14px',
    color: theme.text,
    'font-size': `${config.fontSize}px`,
    'line-height': `${config.lineHeight}`,
    'letter-spacing': '0',
  }),
  quoteStyle: (theme) => ({
    margin: '18px 0',
    padding: '14px 16px',
    background: theme.quoteBackground,
    'border-left': `4px solid ${theme.accent}`,
    'border-radius': `0 ${theme.radius} ${theme.radius} 0`,
    color: theme.text,
    'font-size': '14px',
    'line-height': '1.75',
  }),
  quoteLabel: (theme) =>
    `<span style="${css({
      display: 'block',
      margin: '0 0 8px',
      color: theme.accent,
      'font-family': monoFont,
      'font-size': '10px',
      'font-weight': '600',
      'letter-spacing': '0.08em',
    })}">NOTE</span>`,
  listItem: ({ theme, depth, ordered, number }) => {
    const paragraphPadding = ordered ? '36px' : '20px'
    const marker = ordered ? `${number}` : depth > 1 ? '·' : '›'
    return {
      itemStyle: ordered
        ? {
            margin: '0 0 8px',
            padding: '12px 14px',
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            'border-radius': theme.radius,
          }
        : { margin: '0', padding: '8px 0' },
      paragraphPadding,
      marker,
      markerStyle: ordered
        ? {
            display: 'inline-block',
            width: '24px',
            height: '24px',
            'margin-left': '-36px',
            'margin-right': '12px',
            color: '#ffffff',
            background: theme.accent,
            'border-radius': '6px',
            'font-family': monoFont,
            'font-size': '12px',
            'font-weight': '700',
            'line-height': '24px',
            'text-align': 'center',
            'vertical-align': 'middle',
          }
        : {
            display: 'inline-block',
            width: '10px',
            'margin-left': '-16px',
            'margin-right': '6px',
            color: theme.accent,
            'font-size': depth > 1 ? '20px' : '16px',
            'font-weight': '700',
            'line-height': '1',
            'text-align': 'center',
            'vertical-align': 'baseline',
          },
    }
  },
  strongStyle: (theme) => ({
    color: theme.heading,
    'font-weight': '650',
    background: theme.surfaceStrong,
    padding: '1px 5px',
    'border-radius': '4px',
  }),
  emStyle: (theme) => ({
    color: theme.muted,
    'font-style': 'italic',
  }),
  codeInlineStyle: (theme) => ({
    margin: '0 1px',
    padding: '2px 6px',
    color: '#1a5c3a',
    background: theme.surfaceStrong,
    border: `1px solid ${theme.border}`,
    'border-radius': '4px',
    'font-family': monoFont,
    'font-size': '0.9em',
  }),
  renderCodeBlock: (codeHtml, _rawCode, language, theme) =>
    renderChromeCodeBlock(codeHtml, language, theme, {
      dots: true,
      dotSize: '10px',
      margin: '16px 0',
      headerPadding: '8px 12px',
      prePadding: '14px',
      codeColor: '#e6edf3',
      headerBackground: 'rgba(0, 0, 0, 0.15)',
      languageColor: 'rgba(255, 255, 255, 0.5)',
      languageSize: '10px',
      preFontSize: '12.5px',
      preLineHeight: '1.7',
    }),
  hr: (theme) =>
    `<p style="${css({
      margin: '24px 0',
      color: theme.border,
      'text-align': 'center',
      'font-family': monoFont,
      'font-size': '14px',
      'font-weight': '700',
      'letter-spacing': '5px',
      'line-height': '1',
    })}">··············</p>`,
  linkTextStyle: (theme) => ({
    color: theme.accent,
    'font-weight': '550',
    'text-decoration': 'none',
    'border-bottom': `1px dashed ${theme.accent}`,
    'padding-bottom': '2px',
    'word-break': 'break-all',
  }),
  imageStyle: (theme) => ({
    display: 'block',
    'max-width': '100%',
    height: 'auto',
    margin: '18px auto',
    'border-radius': theme.radius,
    border: `1px solid ${theme.border}`,
    'box-shadow': 'none',
  }),
  tableOpenStyle: (theme) => ({
    width: '100%',
    margin: '18px 0',
    color: theme.text,
    background: '#ffffff',
    border: '0',
    'border-collapse': 'collapse',
    'border-spacing': '0',
    'font-family': monoFont,
    'font-size': '13px',
  }),
  thStyle: (theme) => ({
    padding: '9px 10px',
    color: '#ffffff',
    background: theme.heading,
    border: `1px solid ${theme.border}`,
    'font-weight': '600',
    'text-align': 'left',
  }),
  tdStyle: (theme, tableRowIndex) => ({
    padding: '9px 10px',
    background: tableRowIndex % 2 === 0 ? theme.surfaceStrong : '#ffffff',
    border: `1px solid ${theme.border}`,
    'text-align': 'left',
  }),
}

export const inkTheme = {
  preset,
  useDarkCodeHighlight: true,
  rules,
}
