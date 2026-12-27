/**
 * 日期工具：本地日期以 ISO（YYYY-MM-DD）表示（不依赖第三方日历控件，元指令 4）。
 * 文案走 i18n.translateFor()，格式化走 Intl.DateTimeFormat 跟随语言（L1 规范 §3），
 * 源码内不出现可见语言字面量（check:i18n）。
 */
import { translateFor, type Locale } from './i18n'

export type DateLocale = Locale

export function toISO(date: Date): string {
  const year = date.getFullYear()
  const month = `${date.getMonth() + 1}`.padStart(2, '0')
  const day = `${date.getDate()}`.padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseISO(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day)
}

export function todayISO(): string {
  return toISO(new Date())
}

export function addDays(iso: string, offset: number): string {
  const date = parseISO(iso)
  date.setDate(date.getDate() + offset)
  return toISO(date)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((parseISO(to).getTime() - parseISO(from).getTime()) / 86_400_000)
}

export function weekdayLabel(iso: string, locale: DateLocale = 'zh-CN'): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(parseISO(iso))
}

export function formatMonthDay(iso: string, locale: DateLocale = 'zh-CN'): string {
  return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(parseISO(iso))
}

export function formatFullCN(iso: string, locale: DateLocale = 'zh-CN'): string {
  return `${formatMonthDay(iso, locale)} · ${weekdayLabel(iso, locale)}`
}

export function relativeLabel(iso: string, locale: DateLocale = 'zh-CN'): string {
  const diff = daysBetween(todayISO(), iso)
  if (diff === 0) return translateFor(locale, 'nav.today')
  if (diff === 1) return translateFor(locale, 'nav.tomorrow')
  if (diff === 2) return translateFor(locale, 'nav.dayAfter')
  if (diff === -1) return translateFor(locale, 'nav.yesterday')
  return formatFullCN(iso, locale)
}

/** 本月起止日期（供日历与统计检索使用） */
export function monthSpan(iso: string): { start: string; end: string } {
  const date = parseISO(iso)
  return {
    start: toISO(new Date(date.getFullYear(), date.getMonth(), 1)),
    end: toISO(new Date(date.getFullYear(), date.getMonth() + 1, 0)),
  }
}
