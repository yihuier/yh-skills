import { renderChromeCodeBlock } from './codeBlock.mjs'
import {
  css,
  defaultArticleStyle,
  monoFont,
  warmSerifFont,
} from './shared.mjs'

const preset = {
  id: 'warm-essay',
  name: '暖叙随笔',
  description: '温暖纸感、柔和圆角、波浪划重点，适合个人博客与生活记录。',
  text: '#4a4038',
  muted: '#8a7d72',
  background: '#ffffff',
  surface: '#ffffff',
  surfaceStrong: '#fff3eb',
  accent: '#e07a4f',
  border: '#f0e0d4',
  heading: '#3d342c',
  radius: '14px',
  codeBackground: '#3d342c',
  quoteBackground: '#fff3eb',
  shadow: '0 10px 28px rgba(224, 122, 79, 0.1)',
  defaults: {
    fontSize: 16,
    lineHeight: 1.88,
  },
}

const rules = {
  getArticleStyle: defaultArticleStyle,
  headingStyle: (level, theme) => {
    if (level === 1) {
      return css({
        margin: '0 0 20px',
        color: theme.heading,
        'font-family': warmSerifFont,
        'font-size': '25px',
        'font-weight': '600',
        'line-height': '1.4',
      })
    }
    if (level === 2) {
      return css({
        margin: '34px 0 14px',
        padding: '0 0 10px',
        color: theme.heading,
        'font-family': warmSerifFont,
        'font-size': '20px',
        'font-weight': '600',
        'line-height': '1.4',
      })
    }
    if (level === 3) {
      return css({
        display: 'inline-block',
        margin: '24px 0 10px',
        padding: '5px 14px',
        color: theme.heading,
        background: theme.surfaceStrong,
        border: `1px solid ${theme.border}`,
        'border-radius': '20px',
        'font-size': '16px',
        'font-weight': '600',
        'line-height': '1.5',
      })
    }
    return css({
      margin: '18px 0 8px',
      color: theme.muted,
      'font-size': '14px',
      'font-weight': '500',
      'font-style': 'italic',
      'line-height': '1.5',
    })
  },
  headingDecorations: (level, theme) => {
    if (level === 2) {
      return {
        prefix: '',
        suffix: `<span style="${css({
          display: 'block',
          width: '100%',
          height: '2px',
          margin: '9px 0 0',
          background: `linear-gradient(90deg, ${theme.accent} 0%, #ffd4a8 40%, transparent 100%)`,
          'border-radius': '1px',
        })}">&nbsp;</span>`,
      }
    }
    return { prefix: '', suffix: '' }
  },
  paragraphStyle: ({ theme, config, inQuote, isLastQuoteParagraph }) => ({
    margin: inQuote ? (isLastQuoteParagraph ? '0' : '0 0 10px') : '0 0 16px',
    color: inQuote && isLastQuoteParagraph ? theme.accent : theme.text,
    'font-size':
      inQuote && isLastQuoteParagraph ? '13px' : `${config.fontSize}px`,
    'line-height': `${config.lineHeight}`,
    'letter-spacing': '0',
  }),
  quoteStyle: (theme) => ({
    margin: '20px 0',
    padding: '18px 20px',
    background: theme.quoteBackground,
    border: `1px dashed ${theme.border}`,
    'border-radius': theme.radius,
    color: theme.muted,
    'font-family': warmSerifFont,
    'font-size': '15px',
    'line-height': '1.75',
  }),
  quoteLabel: (theme) =>
    `<span style="${css({
      display: 'block',
      height: '14px',
      color: theme.accent,
      'font-family': warmSerifFont,
      'font-size': '28px',
      'line-height': '1',
    })}">“</span>`,
  listItem: ({ theme, depth, ordered, number }) => {
    const paragraphPadding = ordered ? '26px' : '24px'
    const marker = ordered ? `${number}.` : '■'
    return {
      itemStyle: ordered
        ? {
            margin: '0 0 8px',
            padding: '10px 14px',
            background: theme.surface,
            border: `1px solid ${theme.border}`,
            'border-radius': theme.radius,
          }
        : { margin: '0 0 4px', padding: '8px 0' },
      paragraphPadding,
      marker,
      markerStyle: ordered
        ? {
            display: 'inline-block',
            width: '18px',
            'margin-left': '-26px',
            'margin-right': '8px',
            color: theme.accent,
            'font-family': warmSerifFont,
            'font-size': '16px',
            'font-weight': '600',
            'line-height': 'inherit',
            'text-align': 'left',
            'vertical-align': 'baseline',
          }
        : {
            display: 'inline-block',
            width: '10px',
            'margin-left': '-22px',
            'margin-right': '12px',
            color: depth > 1 ? '#ffd4a8' : theme.accent,
            'font-size': '10px',
            'line-height': '1',
            'text-align': 'center',
            'vertical-align': 'baseline',
            opacity: '0.75',
          },
    }
  },
  strongStyle: (theme) => ({
    color: theme.heading,
    'font-weight': '650',
    'text-decoration': 'underline wavy #ffd4a8 2px',
    'text-underline-offset': '4px',
  }),
  emStyle: () => ({
    color: '#a06840',
    'font-style': 'italic',
  }),
  codeInlineStyle: (theme) => ({
    margin: '0 1px',
    padding: '2px 8px',
    color: '#8a5030',
    background: theme.surfaceStrong,
    border: '0',
    'border-radius': '8px',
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
      margin: '28px 0',
      color: theme.accent,
      'text-align': 'center',
      'font-size': '18px',
      'letter-spacing': '0.3em',
      opacity: '0.5',
    })}">· · ·</p>`,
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
    'box-shadow': theme.shadow,
  }),
  tableOpenStyle: (theme) => ({
    width: '100%',
    margin: '18px 0',
    color: theme.text,
    background: '#ffffff',
    border: `1px solid ${theme.border}`,
    'border-collapse': 'separate',
    'border-spacing': '0',
    'border-radius': theme.radius,
    overflow: 'hidden',
    'font-size': '14px',
  }),
  thStyle: (theme) => ({
    padding: '10px 12px',
    color: '#ffffff',
    background: theme.accent,
    border: '0',
    'border-bottom': `1px solid ${theme.border}`,
    'font-weight': '600',
    'text-align': 'left',
  }),
  tdStyle: (theme) => ({
    padding: '10px 12px',
    background: '#ffffff',
    border: '0',
    'border-bottom': `1px solid ${theme.border}`,
    'text-align': 'left',
  }),
}

export const warmTheme = {
  preset,
  useDarkCodeHighlight: true,
  rules,
}
