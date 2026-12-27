/**
 * 词条内核（零 React 依赖，组件 / lib / 桥接层共用）：
 * - 词条源：src/locales/{zh-CN,en-US}.json，键集一致（check:i18n 校验）
 * - 翻译入口：translateFor(locale, key, params) / translate(key, params)
 * - React 机制（Provider / useT / useI18n）见 ./i18n；本文件独立存在以打破桥接层循环依赖
 */
import enUS from '@/locales/en-US.json'
import zhCN from '@/locales/zh-CN.json'

export type Locale = 'zh-CN' | 'en-US'
export type Lang = Locale

export const LANGS: readonly Locale[] = ['zh-CN', 'en-US']
export const LANG_LABELS: Record<Locale, string> = { 'zh-CN': '中', 'en-US': 'EN' } // i18n-exempt 语言自称
export const LOCALES: ReadonlyArray<{ id: Locale; label: string }> = [
  { id: 'zh-CN', label: '简体中文' }, // i18n-exempt 语言自称
  { id: 'en-US', label: 'English' }, // i18n-exempt 语言自称
]
export const STORAGE_KEY = 'vinlab.lang'

const DICTS: Record<Locale, Record<string, string>> = {
  'zh-CN': zhCN as Record<string, string>,
  'en-US': enUS as Record<string, string>,
}

/** 运行时语言（translate() 使用；Provider 同步） */
let runtimeLocale: Locale = 'zh-CN'

export function setRuntimeLang(lang: Lang): void {
  runtimeLocale = lang
}

/** 旧值迁移：'en' -> 'en-US'、'zh'/'zh-Hans' -> 'zh-CN' */
export function normalizeLocale(raw: unknown): Locale | null {
  if (raw === 'zh-CN' || raw === 'en-US') return raw
  if (raw === 'en') return 'en-US'
  if (raw === 'zh' || raw === 'zh-Hans') return 'zh-CN'
  return null
}

export function detectLocale(): Locale {
  if (typeof window === 'undefined') return 'zh-CN'
  try {
    const saved = normalizeLocale(window.localStorage.getItem(STORAGE_KEY))
    if (saved) return saved
  } catch {
    /* localStorage 不可用时回退 */
  }
  return navigator.language?.toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

/** `{name}` 占位符插值 */
function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  )
}

/** 指定语言翻译：当前语言 -> zh-CN -> 键名本身 */
export function translateFor(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  const dict = DICTS[locale] ?? {}
  let value = dict[key]
  if (value === undefined) {
    value = DICTS['zh-CN'][key]
    if (value === undefined) {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(`[i18n] missing key: ${key}`)
      }
      value = key
    }
  }
  return interpolate(value, params)
}

/** 词条翻译（跟随运行时语言） */
export function translate(key: string, params?: Record<string, string | number>): string {
  return translateFor(runtimeLocale, key, params)
}
