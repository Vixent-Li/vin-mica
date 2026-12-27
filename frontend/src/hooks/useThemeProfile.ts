'use client'

/**
 * 双维度主题状态 Hook（主窗口与托盘小窗共用）。
 * 明暗基准 × 禅意底色 × UI 主题配色；任一窗口切换 → 后端落盘并广播 → 全窗口实时同步。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { bridge } from '@/lib/bridge'
import { applyThemeProfile, type ThemesConfig } from '@/lib/themes'
import type { ThemeMode } from '@/lib/types'

declare global {
  interface Window {
    /** 后端换肤广播入口（evaluate_js 调用） */
    __vinmicaApplyTheme?: (mode: ThemeMode, paletteId: string, uiSchemeId?: string) => void
    /** 检索结果跳转：主窗口定位到日期与卡片 */
    __vinmicaGotoDate?: (date: string, projectId: number) => void
    /** 托盘小窗每次唤醒时触发（重放入场动画） */
    __vinmicaPopoverShown?: () => void
  }
}

export interface ThemeProfileState {
  config: ThemesConfig | null
  mode: ThemeMode
  paletteId: string
  uiSchemeId: string
}

export function useThemeProfile(): ThemeProfileState & {
  setProfile: (mode: ThemeMode, paletteId: string) => Promise<void>
  setUiScheme: (schemeId: string) => Promise<void>
} {
  const [state, setState] = useState<ThemeProfileState>({
    config: null,
    mode: 'light',
    paletteId: 'bamboo',
    uiSchemeId: '',
  })
  const configRef = useRef<ThemesConfig | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    let alive = true

    window.__vinmicaApplyTheme = (mode, paletteId, uiSchemeId = '') => {
      applyThemeProfile(configRef.current, mode, paletteId, uiSchemeId)
      if (alive) setState((prev) => ({ ...prev, mode, paletteId, uiSchemeId }))
    }

    void (async () => {
      try {
        const [themes, settings] = await Promise.all([bridge.getThemes(), bridge.getSettings()])
        configRef.current = themes
        const mode: ThemeMode =
          (settings.theme_mode ?? settings.theme) === 'dark' ? 'dark' : 'light'
        const paletteId = settings.theme_palette || themes.default_palette
        const uiSchemeId = settings.ui_scheme || themes.default_ui_scheme || ''
        applyThemeProfile(themes, mode, paletteId, uiSchemeId)
        if (alive) setState({ config: themes, mode, paletteId, uiSchemeId })
      } catch {
        /* 无桥环境：沿用引导脚本缓存的外观 */
      }
    })()

    return () => {
      alive = false
      delete window.__vinmicaApplyTheme
    }
  }, [])

  const commit = useCallback(
    async (mode: ThemeMode, paletteId: string, uiSchemeId: string) => {
      try {
        await bridge.setThemeProfile(mode, paletteId, uiSchemeId)
      } finally {
        // 广播会回调 __vinmicaApplyTheme；此处兜底（无桥 Mock 环境同样生效）
        applyThemeProfile(configRef.current, mode, paletteId, uiSchemeId)
        setState((prev) => ({ ...prev, mode, paletteId, uiSchemeId }))
      }
    },
    [],
  )

  const setProfile = useCallback(
    (mode: ThemeMode, paletteId: string) =>
      commit(mode, paletteId, stateRef.current.uiSchemeId),
    [commit],
  )

  const setUiScheme = useCallback(
    (schemeId: string) =>
      commit(stateRef.current.mode, stateRef.current.paletteId, schemeId),
    [commit],
  )

  return { ...state, setProfile, setUiScheme }
}
