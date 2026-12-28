import { renderChromeCodeBlock } from './codeBlock.mjs'
import { css, defaultArticleStyle, monoFont } from './shared.mjs'

const preset = {
  id: 'qinghe-note',
  name: '青禾 Note',
  description: '清爽中性底、青绿主色、暖黄划重点，适合技术教程与知识科普。',
  text: '#344345',
  muted: '#6b7280',
  background: '#ffffff',
  surface: '#f3fffb',
  surfaceStrong: '#e8fbf5',
  accent: '#23b990',
  border: '#d7efe8',
  heading: '#172b2d',
  radius: '16px',
  codeBackground: '#142528',
  quoteBackground: '#f3fffb',
  shadow: '0 14px 32px rgba(11, 107, 89, 0.08)',
  defaults: {
    fontSize: 16,
    lineHeight: 1.86,
  },
}

const rules = {
  getArticleStyle: defaultArticleStyle,
  headingStyle: (level, theme) => {
    if (level === 1) {
      return css({
        margin: '0 0 22px',
        padding: '0 0 0 14px',
        color: theme.heading,
        'font-size': '24px',
        'font-weight': '700',
        'line-height': '1.35',
        'border-left': `4px solid ${theme.accent}`,
      })
    }
    if (level === 2) {
      return css({
        margin: '34px 0 14px',
        padding: '0 0 10px',
        color: theme.heading,
        'font-size': '19px',
        'font-weight': '650',
        'line-height': '1.4',
      })
    }
    if (level === 3) {
      return css({
        margin: '26px 0 10px',
        padding: '0 0 6px',
        color: theme.heading,
        'font-size': '17px',
        'font-weight': '600',
        'line-height': '1.4',
        'border-bottom': `1px dashed ${theme.border}`,
      })
    }
    return css({
      display: 'inline-block',
      margin: '20px 0 8px',
      padding: '4px 10px',
      color: theme.accent,
      background: theme.surfaceStrong,
      'border-radius': '6px',
      'font-size': '11px',
      'font-weight': '600',
      'line-height': '1.5',
      'letter-spacing': '0.08em',
    })
  },
  headingDecorations: (level, theme) => {
    if (level === 2) {
      return {
        prefix: '',
        suffix: `<span style="${css({
          display: 'block',
          width: '48px',
          height: '3px',
          margin: '9px 0 0',
          background: `linear-gradient(90deg, ${theme.accent}, #f5c842)`,
          'border-radius': '2px',
        })}">&nbsp;</span>`,
      }
    }
    if (level === 3) {
      return {
        prefix: `<span style="${css({
          display: 'inline-block',
          width: '8px',
          height: '8px',
          margin: '0 8px 2px 0',
          background: theme.accent,
          'border-radius': '50%',
          'font-size': '0',
          'line-height': '0',
          'vertical-align': 'middle',
        })}">&nbsp;</span>`,
        suffix: '',
      }
    }
    return { prefix: '', suffix: '' }
  },
  paragraphStyle: ({ theme, config }) => ({
    margin: '0 0 16px',
    color: theme.text,
    'font-size': `${config.fontSize}px`,
    'line-height': `${config.lineHeight}`,
    'letter-spacing': '0',
  }),
  quoteStyle: (theme) => ({
    margin: '20px 0',
    padding: '16px 18px',
    background: theme.quoteBackground,
    border: `1px solid ${theme.border}`,
    'border-radius': theme.radius,
    color: theme.muted,
    'font-size': '15px',
    'line-height': '1.75',
  }),
  quoteLabel: () => '',
  listItem: ({ theme, depth, ordered, number }) => {
    const paragraphPadding = ordered ? '28px' : '22px'
    const marker = ordered ? `${number}` : depth > 1 ? '○' : '●'
    return {
      itemStyle: { margin: '0 0 4px', padding: '6px 0' },
      paragraphPadding,
      marker,
      markerStyle: ordered
        ? {
            display: 'inline-block',
            width: '18px',
            height: '18px',
            'margin-left': '-28px',
            'margin-right': '10px',
            color: '#ffffff',
            background: theme.accent,
            'border-radius': '50%',
            'font-size': '11px',
            'font-weight': '700',
            'line-height': '18px',
            'text-align': 'center',
            'vertical-align': 'middle',
          }
        : {
            display: 'inline-block',
            width: depth > 1 ? '14px' : '8px',
            'margin-left': depth > 1 ? '-20px' : '-18px',
            'margin-right': depth > 1 ? '6px' : '10px',
            color: theme.accent,
            'font-size': depth > 1 ? '14px' : '11px',
            'line-height': '1',
            'text-align': 'center',
            'vertical-align': 'baseline',
          },
    }
  },
  strongStyle: (theme) => ({
    color: theme.heading,
    'font-weight': '650',
    background: 'linear-gradient(180deg, transparent 55%, #f5c842 55%)',
    padding: '0 2px',
  }),
  emStyle: (theme) => ({
    color: theme.accent,
    'font-style': 'italic',
  }),
  codeInlineStyle: (theme) => ({
    margin: '0 1px',
    padding: '2px 6px',
    color: '#0d5c4a',
    background: theme.surfaceStrong,
    border: '0',
    'border-radius': '6px',
    'font-family': monoFont,
    'font-size': '0.88em',
  }),
  renderCodeBlock: (codeHtml, _rawCode, language, theme) =>
    renderChromeCodeBlock(codeHtml, language, theme, {
      dots: true,
      radius: '12px',
      codeColor: '#c8e6df',
      headerBackground: 'rgba(255, 255, 255, 0.06)',
      languageColor: 'rgba(255, 255, 255, 0.5)',
    }),
  hr: (theme) =>
    `<p style="${css({
      margin: '28px 0',
      color: theme.accent,
      'text-align': 'center',
      'font-size': '10px',
      'line-height': '1',
    })}"><span style="${css({
      display: 'inline-block',
      width: '22px',
      'border-top': `1px solid ${theme.accent}`,
      'vertical-align': 'middle',
      opacity: '0.5',
    })}">&nbsp;</span><span style="${css({
      display: 'inline-block',
      margin: '0 7px',
      'vertical-align': 'middle',
    })}">◆</span><span style="${css({
      display: 'inline-block',
      width: '22px',
      'border-top': `1px solid ${theme.accent}`,
      'vertical-align': 'middle',
      opacity: '0.5',
    })}">&nbsp;</span></p>`,
  linkTextStyle: (theme) => ({
    color: theme.accent,
    'text-decoration': 'none',
    'border-bottom': `1px solid ${theme.accent}`,
    'padding-bottom': '2px',
    'word-break': 'break-all',
  }),
  imageStyle: (theme) => ({
    display: 'block',
    'max-width': '100%',
    height: 'auto',
    margin: '18px auto',
    'border-radius': theme.radius,
    border: '0',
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
    'font-size': '14px',
  }),
  thStyle: (theme) => ({
    padding: '10px 12px',
    color: theme.heading,
    background: theme.surface,
    border: `1px solid ${theme.border}`,
    'font-weight': '600',
    'text-align': 'left',
  }),
  tdStyle: (theme) => ({
    padding: '10px 12px',
    background: '#ffffff',
    border: `1px solid ${theme.border}`,
    'text-align': 'left',
  }),
}

export const qingheTheme = {
  preset,
  useDarkCodeHighlight: true,
  rules,
}
