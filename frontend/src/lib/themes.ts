/**
 * 双维度主题：明暗基准（light / dark） × 禅意底色（palette） × UI 主题配色（ui_scheme）。
 * 配置来源：desktop/themes.json（外置可手改），经桥接 get_themes() 注入 CSS 变量。
 */
import type { ThemeMode } from './types'

export interface PaletteVars {
  [key: string]: string
}

export interface PaletteDef {
  id: string
  name: string
  dot: string
  light: PaletteVars
  dark: PaletteVars
}

/** UI 主题配色（应用整体强调色 + 同族分类色，与笔记分类色解耦） */
export interface UiScheme {
  id: string
  name: string
  dot: string
  light: PaletteVars
  dark: PaletteVars
}

export interface ThemesConfig {
  version: number
  default_palette: string
  default_ui_scheme?: string
  palettes: PaletteDef[]
  ui_schemes?: UiScheme[]
}

/** 启动引导脚本与运行时共用的本地缓存键（避免首帧闪色）。 */
export const THEME_CACHE_KEY = 'vin-mica-theme-profile'

export function findPalette(
  config: ThemesConfig | null,
  paletteId: string,
): PaletteDef | null {
  if (!config) return null
  return config.palettes.find((p) => p.id === paletteId) ?? config.palettes[0] ?? null
}

export function findUiScheme(
  config: ThemesConfig | null,
  schemeId: string,
): UiScheme | null {
  if (!config) return null
  return config.ui_schemes?.find((s) => s.id === schemeId) ?? config.ui_schemes?.[0] ?? null
}

/**
 * 注入根节点 data-theme / data-palette / data-ui-scheme + CSS 变量：
 * 先铺底色 palette，再叠 UI 主题配色（accent / 分类色由 scheme 覆盖）。
 */
export function applyThemeProfile(
  config: ThemesConfig | null,
  mode: ThemeMode,
  paletteId: string,
  uiSchemeId = '',
): void {
  if (typeof document === 'undefined') return
  const palette = findPalette(config, paletteId)
  const scheme = uiSchemeId ? findUiScheme(config, uiSchemeId) : null
  const root = document.documentElement
  root.dataset.theme = mode
  root.dataset.palette = palette?.id ?? paletteId
  if (scheme) root.dataset.uiScheme = scheme.id

  const vars: PaletteVars = {
    ...(palette ? palette[mode] : null),
    ...(scheme ? scheme[mode] : null),
  }
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value)
  }

  try {
    window.localStorage.setItem(
      THEME_CACHE_KEY,
      JSON.stringify({
        mode,
        paletteId: palette?.id ?? paletteId,
        uiSchemeId: scheme?.id ?? uiSchemeId,
        vars,
      }),
    )
  } catch {
    /* 隐私模式等场景忽略 */
  }
}
