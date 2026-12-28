import { renderChromeCodeBlock } from './codeBlock.mjs'
import { articleFont, css, monoFont, serifFont } from './shared.mjs'

const ink = '#191a1c'
const inkSoft = '#33353a'
const vermilion = '#c3452e'
const canvas = '#ffffff'
const paperTint = '#f6f5f2'
const paperTintStrong = '#eeece7'
const hairline = '#e3e1db'
const hairlineStrong = '#c9c6be'
const vermilionTint = 'rgba(195, 69, 46, 0.08)'
const vermilionTintStrong = 'rgba(195, 69, 46, 0.14)'

const preset = {
  id: 'inkstone-essay',
  name: '墨砚书简',
  description: '白底墨色、朱砂印记、分层语法，展册文人气质，适合文化随笔与深度长文。',
  text: '#3b3d42',
  muted: '#6f7276',
  background: canvas,
  surface: paperTint,
  surfaceStrong: paperTintStrong,
  accent: vermilion,
  border: hairline,
  heading: ink,
  radius: '2px',
  codeBackground: ink,
  quoteBackground: paperTint,
  shadow: '0 16px 32px rgba(25, 26, 28, 0.12)',
  defaults: {
    fontSize: 16,
    lineHeight: 1.9,
  },
}

const rules = {
  getArticleStyle: (theme, config) =>
    css({
      width: '100%',
      'max-width': '100%',
      'box-sizing': 'border-box',
      padding: '22px 0 46px',
      color: theme.text,
      background: canvas,
      'font-family': articleFont,
      'font-size': `${config.fontSize}px`,
      'line-height': `${config.lineHeight}`,
      'word-break': 'break-word',
      'overflow-wrap': 'break-word',
    }),
  headingStyle: (level) => {
    if (level === 1) {
      return css({
        display: 'block',
        margin: '0 0 30px',
        padding: '20px 18px 18px',
        color: ink,
        background: canvas,
        border: `1px solid ${hairlineStrong}`,
        'border-top': `2px solid ${ink}`,
        'border-left': `4px solid ${vermilion}`,
        'box-shadow': `6px 6px 0 ${paperTintStrong}`,
        'box-sizing': 'border-box',
        'font-family': serifFont,
        'font-size': '22px',
        'font-weight': '600',
        'line-height': '1.4',
        'letter-spacing': '0.02em',
      })
    }
    if (level === 2) {
      return css({
        margin: '42px 0 18px',
        color: ink,
        'font-family': serifFont,
        'font-size': '20px',
        'font-weight': '600',
        'line-height': '1.35',
        'letter-spacing': '0.02em',
      })
    }
    if (level === 3) {
      return css({
        margin: '28px 0 10px',
        padding: '8px 12px 8px 10px',
        color: inkSoft,
        background: `linear-gradient(90deg, ${paperTint} 0%, rgba(246, 245, 242, 0) 84%)`,
        'font-family': serifFont,
        'font-size': '16.5px',
        'font-weight': '600',
        'line-height': '1.42',
      })
    }
    return css({
      display: 'inline-block',
      margin: '22px 0 9px',
      padding: '0 0 4px',
      color: inkSoft,
      'border-bottom': `1px dashed ${hairlineStrong}`,
      'font-family': serifFont,
      'font-size': '14px',
      'font-weight': '600',
      'letter-spacing': '0.04em',
      'line-height': '1.5',
    })
  },
  headingDecorations: (level) => {
    if (level === 1) {
      return {
        prefix: '',
        suffix: `<span style="${css({
          display: 'block',
          margin: '16px 0 0',
          'font-size': '0',
          'line-height': '0',
        })}"><span style="${css({
          display: 'inline-block',
          width: '48px',
          height: '1px',
          background: `linear-gradient(90deg, ${ink} 0 38px, ${vermilion} 38px)`,
          'vertical-align': 'middle',
          'font-size': '0',
          'line-height': '0',
        })}">&nbsp;</span><span style="${css({
          display: 'inline-block',
          width: '22px',
          height: '22px',
          margin: '0 0 0 10px',
          color: vermilion,
          background: vermilionTint,
          border: `1px solid ${vermilion}`,
          'font-family': serifFont,
          'font-size': '11px',
          'font-weight': '500',
          'line-height': '20px',
          'text-align': 'center',
          'vertical-align': 'middle',
          'box-sizing': 'border-box',
        })}">砚</span></span>`,
      }
    }
    if (level === 2) {
      return {
        prefix: `<span style="${css({
          display: 'inline-block',
          width: '24px',
          height: '24px',
          margin: '0 10px 0 0',
          color: vermilion,
          background: vermilionTint,
          border: `1px solid ${vermilion}`,
          'font-family': serifFont,
          'font-size': '12px',
          'font-weight': '600',
          'line-height': '22px',
          'text-align': 'center',
          'vertical-align': '2px',
          'box-sizing': 'border-box',
        })}">章</span>`,
        suffix: `<span style="${css({
          display: 'block',
          height: '1px',
          margin: '12px 0 0',
          background: `linear-gradient(90deg, ${ink} 0 38px, ${vermilion} 38px 46px, ${hairline} 46px)`,
          'font-size': '0',
          'line-height': '0',
        })}">&nbsp;</span>`,
      }
    }
    if (level === 3) {
      return {
        prefix: `<span style="${css({
          display: 'inline-block',
          width: '14px',
          height: '8px',
          margin: '0 10px 0 0',
          'border-bottom': `2px solid ${vermilion}`,
          transform: 'skewX(-24deg)',
          'vertical-align': '2px',
          'font-size': '0',
          'line-height': '0',
        })}">&nbsp;</span>`,
        suffix: '',
      }
    }
    return { prefix: '', suffix: '' }
  },
  paragraphStyle: ({ theme, config, inQuote }) => ({
    margin: '0 0 19px',
    color: inQuote ? inkSoft : theme.text,
    'font-size': `${config.fontSize}px`,
    'line-height': `${config.lineHeight}`,
    'letter-spacing': inQuote ? '0.04em' : '0.015em',
    'font-family': inQuote ? serifFont : undefined,
    'text-align': 'justify',
  }),
  quoteStyle: () => ({
    margin: '28px 0',
    padding: '18px 18px 16px',
    background: paperTint,
    border: `1px solid ${hairline}`,
    'border-left': `3px solid ${vermilion}`,
    'box-shadow': `inset 6px 0 0 ${vermilionTint}`,
    color: inkSoft,
    'text-align': 'left',
    'font-size': '15.5px',
    'line-height': '1.9',
  }),
  quoteLabel: () =>
    `<span style="${css({
      display: 'inline-block',
      width: '24px',
      height: '24px',
      margin: '0 0 10px',
      color: vermilion,
      background: canvas,
      border: `1px solid ${vermilion}`,
      'font-family': serifFont,
      'font-size': '12px',
      'font-weight': '600',
      'line-height': '22px',
      'text-align': 'center',
      'box-sizing': 'border-box',
    })}">引</span>`,
  listItem: ({ depth, ordered, number }) => {
    if (ordered) {
      return {
        itemStyle: {
          margin: '4px 0',
          padding: '6px 8px 6px 0',
          background: `linear-gradient(90deg, ${vermilionTint} 0%, rgba(195, 69, 46, 0) 78%)`,
        },
        paragraphPadding: '42px',
        marker: String(number).padStart(2, '0'),
        markerStyle: {
          display: 'inline-block',
          width: '28px',
          height: '26px',
          'margin-left': '-42px',
          'margin-right': '14px',
          color: vermilion,
          background: canvas,
          border: `1px solid ${vermilion}`,
          'font-family': serifFont,
          'font-size': '13px',
          'font-weight': '600',
          'line-height': '24px',
          'text-align': 'center',
          'vertical-align': '1px',
          'box-sizing': 'border-box',
        },
      }
    }
    return {
      itemStyle: {
        margin: '4px 0',
        padding: '5px 8px',
        background: `linear-gradient(90deg, ${paperTint} 0%, rgba(246, 245, 242, 0) 82%)`,
      },
      paragraphPadding: '20px',
      marker: depth > 1 ? '◇' : '◆',
      markerStyle: {
        display: 'inline-block',
        width: '10px',
        'margin-left': '-20px',
        'margin-right': '10px',
        color: vermilion,
        'font-size': depth > 1 ? '9px' : '7px',
        'font-weight': '700',
        'line-height': 'inherit',
        'text-align': 'center',
        'vertical-align': '2px',
      },
    }
  },
  strongStyle: () => ({
    color: ink,
    'font-weight': '650',
    background:
      'linear-gradient(180deg, transparent 58%, rgba(195, 69, 46, 0.12) 58%)',
    padding: '0 2px',
  }),
  emStyle: () => ({
    color: inkSoft,
    'font-family': serifFont,
    'font-style': 'italic',
    'letter-spacing': '0.02em',
    'border-bottom': '1px dotted rgba(195, 69, 46, 0.56)',
    'padding-bottom': '1px',
  }),
  codeInlineStyle: () => ({
    margin: '0 2px',
    padding: '1px 7px 2px 8px',
    color: ink,
    background: paperTintStrong,
    border: `1px solid ${hairlineStrong}`,
    'border-left': `2px solid ${vermilion}`,
    'border-radius': '2px',
    'font-family': monoFont,
    'font-size': '0.86em',
    'white-space': 'nowrap',
  }),
  renderCodeBlock: (codeHtml, _rawCode, language, theme) =>
    renderChromeCodeBlock(codeHtml, language, theme, {
      margin: '20px 0',
      radius: '2px',
      border: '1px solid #2c2d2f',
      shadow: '8px 8px 0 rgba(25, 26, 28, 0.08)',
      headerPadding: '9px 14px',
      prePadding: '15px 16px',
      codeColor: '#e6e4de',
      headerBackground: 'rgba(255, 255, 255, 0.04)',
      languageColor: 'rgba(255, 255, 255, 0.42)',
      languageSize: '10px',
      preFontSize: '12.5px',
      preLineHeight: '1.74',
    }),
  hr: () =>
    `<p style="${css({
      margin: '40px 0',
      'text-align': 'center',
      'font-size': '0',
      'line-height': '0',
    })}"><span style="${css({
      display: 'inline-block',
      width: '52px',
      'border-top': `1px solid ${hairlineStrong}`,
      'vertical-align': 'middle',
      'font-size': '0',
      'line-height': '0',
    })}">&nbsp;</span><span style="${css({
      display: 'inline-block',
      width: '6px',
      height: '6px',
      margin: '0 14px',
      background: vermilion,
      transform: 'rotate(45deg)',
      'vertical-align': 'middle',
      'font-size': '0',
      'line-height': '0',
    })}">&nbsp;</span><span style="${css({
      display: 'inline-block',
      width: '52px',
      'border-top': `1px solid ${hairlineStrong}`,
      'vertical-align': 'middle',
      'font-size': '0',
      'line-height': '0',
    })}">&nbsp;</span></p>`,
  linkTextStyle: () => ({
    color: vermilion,
    background: `linear-gradient(180deg, transparent 72%, ${vermilionTintStrong} 72%)`,
    'text-decoration': 'none',
    'border-bottom': '1px solid rgba(195, 69, 46, 0.4)',
    'padding-bottom': '1px',
    'word-break': 'break-all',
  }),
  imageStyle: () => ({
    display: 'block',
    'max-width': '100%',
    height: 'auto',
    margin: '26px auto 32px',
    padding: '4px',
    background: canvas,
    border: `1px solid ${ink}`,
    'border-radius': '0',
    'box-shadow': `7px 7px 0 ${paperTintStrong}`,
    'box-sizing': 'border-box',
  }),
  tableOpenStyle: (theme) => ({
    width: '100%',
    margin: '20px 0',
    color: theme.text,
    background: 'transparent',
    border: '0',
    'border-collapse': 'collapse',
    'border-spacing': '0',
    'font-size': '13.5px',
  }),
  thStyle: () => ({
    padding: '10px 12px',
    color: '#f7f5f0',
    background: ink,
    border: '0',
    'border-top': `1px solid ${ink}`,
    'border-bottom': `1px solid ${ink}`,
    'font-weight': '650',
    'letter-spacing': '0.06em',
    'text-align': 'left',
  }),
  tdStyle: (_theme, tableRowIndex) => ({
    padding: '11px 12px',
    background: tableRowIndex % 2 === 0 ? paperTint : 'transparent',
    border: '0',
    'border-bottom': `1px solid ${hairline}`,
    'text-align': 'left',
  }),
}

export const inkstoneTheme = {
  preset,
  useDarkCodeHighlight: true,
  rules,
}
