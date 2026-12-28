import { editorialTheme } from './editorial.mjs'
import { inkTheme } from './ink.mjs'
import { inkstoneTheme } from './inkstone.mjs'
import { minimalTheme } from './minimal.mjs'
import { qingheTheme } from './qinghe.mjs'
import { warmTheme } from './warm.mjs'

export const DEFAULT_THEME_ID = 'qinghe-note'

export const themeModules = [
  qingheTheme,
  editorialTheme,
  inkTheme,
  warmTheme,
  minimalTheme,
  inkstoneTheme,
]

const themeById = new Map(themeModules.map((mod) => [mod.preset.id, mod]))

export function listThemes() {
  return themeModules.map((mod) => ({
    id: mod.preset.id,
    name: mod.preset.name,
    description: mod.preset.description,
    fontSize: mod.preset.defaults.fontSize,
    lineHeight: mod.preset.defaults.lineHeight,
    useDarkCodeHighlight: mod.useDarkCodeHighlight,
  }))
}

export function getThemeModule(themeId = DEFAULT_THEME_ID) {
  const id = String(themeId || DEFAULT_THEME_ID).trim()
  const mod = themeById.get(id)
  if (!mod) {
    const valid = themeModules.map((m) => m.preset.id).join(', ')
    throw new Error(`Unknown theme "${id}". Available themes: ${valid}`)
  }
  return mod
}
