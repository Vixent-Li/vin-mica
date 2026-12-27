'use client'

/**
 * VIN-Mica i18n（VINLAB 通用机制 + 桌面桥接同步）
 *
 * 标准（docs/universal-standards.md §3）：
 * - 语言：zh-CN（默认）/ en-US，词条内核见 ./dict（src/locales/*.json，键集一致）
 * - 入口：useT() / translate()，缺键回退 zh-CN -> 键名本身（dev 模式 console.warn）
 * - 持久化：localStorage["vinlab.lang"]，初始化按 保存值 -> app_settings.locale（仅显式设置）-> navigator -> zh-CN
 *
 * 桌面扩展（保留原 __vinmica* 桥接协议）：
 * - setLocale 双写 localStorage 与 app_settings.locale（桥接失败静默，浏览器独立调试可用）
 * - window.__vinmicaApplyLocale 广播窗口（evaluate_js 跨窗同步），旧值 'en' 自动迁移为 'en-US'
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { JSX, ReactNode } from 'react'

import {
  normalizeLocale,
  setRuntimeLang,
  translateFor,
  STORAGE_KEY,
  type Lang,
  type Locale,
} from './dict'
import { bridge } from './bridge'

export {
  LANGS,
  LANG_LABELS,
  LOCALES,
  STORAGE_KEY,
  detectLocale,
  setRuntimeLang,
  translate,
  translateFor,
  type Lang,
  type Locale,
} from './dict'

interface I18nContextValue {
  locale: Locale
  lang: Lang
  t: (key: string, vars?: Record<string, string | number>) => string
  setLocale: (locale: Locale) => Promise<void>
  setLang: (lang: Lang) => void
}

const I18nContext = createContext<I18nContextValue | null>(null)

declare global {
  interface Window {
    /** 语言广播窗口（evaluate_js 跨窗同步） */
    __vinmicaApplyLocale?: (locale: Locale) => void
  }
}

export function I18nProvider(props: { children: ReactNode }): JSX.Element {
  const [locale, setLocaleState] = useState<Locale>('zh-CN')

  useEffect(() => {
    let alive = true

    const apply = (next: Locale) => {
      setRuntimeLang(next)
      setLocaleState(next)
      document.documentElement.lang = next
    }

    // 广播窗口：桌面跨窗语言同步（保留原协议）
    window.__vinmicaApplyLocale = (next) => {
      if (alive) apply(normalizeLocale(next) ?? 'zh-CN')
    }

    void (async () => {
      // 优先级：localStorage -> app_settings.locale（仅显式设置） -> navigator -> zh-CN
      let resolved: Locale | null = null
      try {
        resolved = normalizeLocale(window.localStorage.getItem(STORAGE_KEY))
      } catch {
        /* localStorage 不可用 */
      }
      if (!resolved) {
        try {
          const settings: unknown = await bridge.getSettings()
          const bag =
            typeof settings === 'object' && settings !== null
              ? (settings as Record<string, unknown>)
              : {}
          if (Object.prototype.hasOwnProperty.call(bag, 'locale')) {
            resolved = normalizeLocale(bag['locale'])
          }
        } catch {
          /* 桥接不可用（浏览器独立调试） */
        }
      }
      if (!resolved) {
        resolved =
          typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('zh')
            ? 'zh-CN'
            : 'en-US'
      }
      if (alive) {
        apply(resolved)
        try {
          window.localStorage.setItem(STORAGE_KEY, resolved)
        } catch {
          /* 写失败忽略 */
        }
      }
    })()

    return () => {
      alive = false
      delete window.__vinmicaApplyLocale
    }
  }, [])

  /** 切换语言：本地立即生效，双写 localStorage 与 app_settings（失败静默） */
  const setLocale = useCallback(async (next: Locale) => {
    setRuntimeLang(next)
    setLocaleState(next)
    document.documentElement.lang = next
    try {
      window.localStorage.setItem(STORAGE_KEY, next)
    } catch {
      /* 写失败忽略 */
    }
    try {
      await bridge.updateSetting('locale', next)
    } catch {
      /* 桥接失败仍本地生效（浏览器独立调试） */
    }
  }, [])

  const setLang = useCallback(
    (next: Lang) => {
      void setLocale(next)
    },
    [setLocale],
  )

  const value = useMemo<I18nContextValue>(
    () => ({ locale, lang: locale, t: (key, vars) => translateFor(locale, key, vars), setLocale, setLang }),
    [locale, setLocale, setLang],
  )

  return <I18nContext.Provider value={value}>{props.children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useI18n must be used within <I18nProvider>')
  return ctx
}

/** 轻量入口：const t = useT(); t('nav.today') */
export function useT(): I18nContextValue['t'] {
  return useI18n().t
}
