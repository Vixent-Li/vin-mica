'use client'

/**
 * 全局 UI 缩放：字号（rem 根比例）+ 间距密度（--space-scale）。
 * 4 档字号一键切换 + Ctrl+= / Ctrl+- 微调；密度三档（紧凑/标准/宽松）；
 * 持久化 app_settings 并广播到所有窗口。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { bridge } from '@/lib/bridge'

declare global {
  interface Window {
    /** 后端字号广播入口（evaluate_js 调用） */
    __vinmicaApplyFontScale?: (scale: number) => void
    /** 后端密度广播入口（evaluate_js 调用） */
    __vinmicaApplyDensity?: (density: number) => void
  }
}

export const FONT_PRESETS = [0.9, 1, 1.15, 1.3]
export const FONT_LABELS: Record<string, string> = {
  '0.9': '紧凑',  // i18n-exempt 预设档位名（产品命名）
  '1': '标准',  // i18n-exempt 预设档位名（产品命名）
  '1.15': '舒适',  // i18n-exempt 预设档位名（产品命名）
  '1.3': '大字',  // i18n-exempt 预设档位名（产品命名）
}
export const DENSITY_PRESETS = [0.85, 1, 1.18]
export const DENSITY_LABELS: Record<string, string> = {
  '0.85': '紧凑',  // i18n-exempt 预设档位名（产品命名）
  '1': '标准',  // i18n-exempt 预设档位名（产品命名）
  '1.18': '宽松',  // i18n-exempt 预设档位名（产品命名）
}

const MIN_SCALE = 0.8
const MAX_SCALE = 1.5
const STEP = 0.05

function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(value * 100) / 100))
}

function clampDensity(value: number): number {
  return Math.min(1.3, Math.max(0.8, Math.round(value * 100) / 100))
}

function applyScale(scale: number) {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--font-scale', String(scale))
}

function applyDensity(density: number) {
  if (typeof document === 'undefined') return
  document.documentElement.style.setProperty('--space-scale', String(density))
}

export function useUiScale() {
  const [scale, setScaleState] = useState(1)
  const [density, setDensityState] = useState(1)
  const scaleRef = useRef(1)
  const densityRef = useRef(1)

  const setScale = useCallback(async (value: number) => {
    const next = clampScale(value)
    scaleRef.current = next
    applyScale(next)
    setScaleState(next)
    await bridge.setFontScale(next).catch(() => undefined)
  }, [])

  const stepBy = useCallback(
    (direction: 1 | -1) => setScale(scaleRef.current + direction * STEP),
    [setScale],
  )

  const setDensity = useCallback(async (value: number) => {
    const next = clampDensity(value)
    densityRef.current = next
    applyDensity(next)
    setDensityState(next)
    await bridge.setDensity(next).catch(() => undefined)
  }, [])

  useEffect(() => {
    void (async () => {
      try {
        const state = await bridge.getAppState()
        const savedScale = Number(state.font_scale)
        if (Number.isFinite(savedScale) && savedScale >= MIN_SCALE && savedScale <= MAX_SCALE) {
          scaleRef.current = savedScale
          applyScale(savedScale)
          setScaleState(savedScale)
        }
        const savedDensity = Number(state.density)
        if (Number.isFinite(savedDensity) && savedDensity >= 0.8 && savedDensity <= 1.3) {
          densityRef.current = savedDensity
          applyDensity(savedDensity)
          setDensityState(savedDensity)
        }
      } catch {
        /* 无桥环境忽略 */
      }
    })()

    window.__vinmicaApplyFontScale = (value) => {
      const next = clampScale(value)
      scaleRef.current = next
      applyScale(next)
      setScaleState(next)
    }
    window.__vinmicaApplyDensity = (value) => {
      const next = clampDensity(value)
      densityRef.current = next
      applyDensity(next)
      setDensityState(next)
    }

    return () => {
      delete window.__vinmicaApplyFontScale
      delete window.__vinmicaApplyDensity
    }
  }, [])

  /* Ctrl + = / Ctrl + - 实时微调（顺带防止浏览器缩放干扰） */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key === '=' || event.key === '+') {
        event.preventDefault()
        void stepBy(1)
      } else if (event.key === '-') {
        event.preventDefault()
        void stepBy(-1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [stepBy])

  return { scale, setScale, stepBy, density, setDensity }
}
