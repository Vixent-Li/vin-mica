'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'

import { useI18n } from '@/lib/i18n'

/**
 * CalendarPanel —— 左栏统一完整日历面板（月视图网格 + 本周条 + 今日回跳）
 * 合并原「顶部迷你日历弹层 + 本周条」：常驻左栏非弹层，不处理 Esc / 外部点击；
 * 日期计算（YYYY-MM-DD、本地时区）文件内自包含，除 React 外零依赖；样式仅用 Tailwind 工具类 + 既有令牌。
 * 分类色块为动态颜色，仅此一处以行内 style 注入（颜色值来自 categoryColor 回调）。
 */

/** 单日待办信息 */
export interface CalendarDayInfo {
  count: number          // 该日未完成待办数
  categories: string[]   // 该日待办的分类标签（如 ['工作','Idea']），用于色块标记
}

export interface CalendarPanelProps {
  selected: string                                  // 'YYYY-MM-DD'
  marks?: Record<string, CalendarDayInfo>           // 有待办的日子
  onSelect: (date: string) => void
  onMonthChange?: (year: number, month: number) => void   // month 为 1-12
  categoryColor?: (label: string) => string         // 分类→颜色（CSS 颜色字面量或 var()）
  className?: string
  firstDayOfWeek?: 0 | 1                            // 默认 1（周一）
}

/** 星期表头文案键（下标 0 对应周日，渲染时经 t() 取本地化文案） */
const WEEKDAY_KEYS = [
  'calendar.weekday.0',
  'calendar.weekday.1',
  'calendar.weekday.2',
  'calendar.weekday.3',
  'calendar.weekday.4',
  'calendar.weekday.5',
  'calendar.weekday.6',
]

/** 内置分类回退色（categoryColor 未提供时使用） */
const FALLBACK_CATEGORY_COLORS: Record<string, string> = {
  工作: '#8A9AA2',  // i18n-exempt 数据键（category_tag）
  Idea: '#C79A6B',
  日常: '#8FA98C',  // i18n-exempt 数据键（category_tag）
}

/** 未登记分类的兜底色板（与回退映射同源，保证确定性） */
const FALLBACK_PALETTE = ['#8A9AA2', '#C79A6B', '#8FA98C']

/** 日期格底部色块上限 */
const MAX_BARS = 3

/** 滑动过渡退场时长（入场由 duration-soft 接管） */
const MOTION_MS = 140

/** 月视图单格 */
interface DayCell {
  key: string // 'YYYY-MM-DD'
  day: number // 月内日号
  inMonth: boolean // 是否属于当前展示月
}

/** 数字补零至两位 */
function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

/** Date → 'YYYY-MM-DD'（本地时区） */
function toKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

/** 'YYYY-MM-DD' → Date（本地时区零点） */
function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map((part) => Number(part))
  return new Date(y || 1970, (m || 1) - 1, d || 1)
}

/** 本地时区偏移 n 天（夏令时安全：用 Y/M/D 构造而非毫秒加减） */
function addDays(base: Date, n: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + n)
}

/** 构建 6×7=42 格月视图（含上/下月溢出日期），全部本地时区运算 */
function buildGrid(year: number, month1: number, firstDay: number): DayCell[] {
  const offset = (new Date(year, month1 - 1, 1).getDay() - firstDay + 7) % 7
  const start = new Date(year, month1 - 1, 1 - offset)
  const cells: DayCell[] = []
  for (let i = 0; i < 42; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
    cells.push({ key: toKey(d), day: d.getDate(), inMonth: d.getMonth() === month1 - 1 })
  }
  return cells
}

/** 滑动阶段：rest 静止 / leaving 退场 / poised 已换内容未过渡复位；工具类纯 Tailwind 驱动，无额外 CSS */
type MotionPhase = 'rest' | 'leaving' | 'poised'

function motionClassFor(phase: MotionPhase, dir: number): string {
  const moving = 'transition-all duration-soft ease-soft'
  if (phase === 'leaving') return `${dir > 0 ? '-translate-x-2' : 'translate-x-2'} opacity-0 ${moving}`
  if (phase === 'poised') return `${dir > 0 ? 'translate-x-2' : '-translate-x-2'} opacity-0`
  return `translate-x-0 opacity-100 ${moving}`
}

/** 轻量滑动淡入淡出：run(dir, swap) 先让旧内容滑出淡出，MOTION_MS 后执行 swap()，再滑入淡入 */
function useSlideMotion(): { motionClass: string; run: (dir: number, swap: () => void) => void } {
  const [phase, setPhase] = useState<MotionPhase>('rest')
  const [dir, setDir] = useState(1)
  const timerRef = useRef<number | null>(null)
  const rafRef = useRef<number | null>(null)

  // 卸载时清理定时器 / 动画帧
  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current)
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  const run = useCallback((nextDir: number, swap: () => void) => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current)
    if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    setDir(nextDir)
    setPhase('leaving')
    timerRef.current = window.setTimeout(() => {
      swap()
      setPhase('poised')
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null
        setPhase('rest')
      })
    }, MOTION_MS)
  }, [])

  return { motionClass: motionClassFor(phase, dir), run }
}

/** 分类 → CSS 颜色：优先 categoryColor，其次内置映射，最后按标签哈希兜底 */
function resolveCategoryColor(label: string, categoryColor?: (label: string) => string): string {
  if (categoryColor) {
    const color = categoryColor(label)
    if (color) return color
  }
  const fallback = FALLBACK_CATEGORY_COLORS[label]
  if (fallback) return fallback
  let hash = 0
  for (let i = 0; i < label.length; i += 1) hash = (hash * 31 + label.charCodeAt(i)) % 997
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length]
}

export default function CalendarPanel({
  selected,
  marks,
  onSelect,
  onMonthChange,
  categoryColor,
  className = '',
  firstDayOfWeek = 1,
}: CalendarPanelProps) {
  const { t } = useI18n()
  const selectedDate = useMemo(() => parseKey(selected), [selected])
  const [view, setView] = useState(() => ({
    year: selectedDate.getFullYear(),
    month: selectedDate.getMonth() + 1,
  }))

  // 月网格 / 本周条各自独立的滑动过渡
  const { motionClass: gridMotionClass, run: runGrid } = useSlideMotion()
  const { motionClass: weekMotionClass, run: runWeek } = useSlideMotion()

  // 展示月镜像 + 回调镜像：effect 读 ref 取最新值，翻页状态 / 父组件内联回调不进依赖
  const viewRef = useRef(view)
  const monthChangeRef = useRef(onMonthChange)
  useEffect(() => {
    viewRef.current = view
    monthChangeRef.current = onMonthChange
  }, [view, onMonthChange])

  // 外部选中跨月时月网格跟随（覆盖点击溢出格 / 本周条 ±7 天跨月 / 外部改选）
  useEffect(() => {
    const y = selectedDate.getFullYear()
    const m = selectedDate.getMonth() + 1
    const cur = viewRef.current
    if (cur.year === y && cur.month === m) return
    runGrid(y * 12 + m > cur.year * 12 + cur.month ? 1 : -1, () => {
      setView({ year: y, month: m })
      monthChangeRef.current?.(y, m)
    })
  }, [selectedDate, runGrid])

  const today = new Date()
  const todayKey = toKey(today)
  const cells = useMemo(
    () => buildGrid(view.year, view.month, firstDayOfWeek),
    [view.year, view.month, firstDayOfWeek],
  )
  const weekLabels = useMemo(
    () => WEEKDAY_KEYS.map((_, i) => t(WEEKDAY_KEYS[(i + firstDayOfWeek) % 7])),
    [firstDayOfWeek, t],
  )

  /** 翻月（delta = ±1），网格滑动淡入淡出 + 回调 onMonthChange */
  const changeMonth = (delta: number): void => {
    runGrid(delta, () => {
      const cur = viewRef.current
      const base = new Date(cur.year, cur.month - 1 + delta, 1)
      const y = base.getFullYear()
      const m = base.getMonth() + 1
      setView({ year: y, month: m })
      monthChangeRef.current?.(y, m)
    })
  }

  /** 「今天」：一键回到今天并选中（跨月时网格同步滑动切换） */
  const goToday = (): void => {
    const y = today.getFullYear()
    const m = today.getMonth() + 1
    const cur = viewRef.current
    const key = toKey(today)
    if (cur.year === y && cur.month === m) {
      onSelect(key)
      return
    }
    runGrid(y * 12 + m > cur.year * 12 + cur.month ? 1 : -1, () => {
      setView({ year: y, month: m })
      monthChangeRef.current?.(y, m)
      onSelect(key)
    })
  }

  /** 月网格日期格样式：选中 > 今天 > 有记录 > 溢出 > 普通 */
  const dayClass = (cell: DayCell, hasMark: boolean): string => {
    const base =
      'flex h-8 flex-col items-center justify-center gap-[2px] rounded-[var(--radius-sm)] border text-t5 font-semibold leading-none transition-colors duration-soft ease-soft'
    if (cell.key === selected) return `${base} border-transparent bg-accent text-canvas` // 选中：accent 填充 + 反白，优先级最高
    if (cell.key === todayKey) return `${base} border-accent text-accent ${hasMark ? 'bg-accent-soft' : ''} hover:bg-accent-soft` // 今日：accent 细描边
    if (!cell.inMonth) return `${base} border-transparent text-ink-soft opacity-40 hover:bg-surface-2 hover:opacity-80` // 溢出日期低透明度但可点击
    if (hasMark) return `${base} border-transparent bg-accent-soft text-accent hover:bg-surface-2` // 有记录未选中：淡底 accent-soft
    return `${base} border-transparent text-ink hover:bg-surface-2`
  }

  /** 本周条日格样式已移除（Phase 8 布局瘦身） */

  /** 日期格底部分类色块（最多 3 条 6×3px 圆角条，颜色由 categoryColor 提供） */
  const renderBars = (key: string): ReactNode => {
    const info = marks?.[key]
    if (!info || info.count <= 0) return null
    const labels: string[] = []
    for (const label of info.categories) {
      if (!labels.includes(label)) labels.push(label)
      if (labels.length >= MAX_BARS) break
    }
    return (
      <span className="flex h-[3px] items-center gap-[2px]">
        {labels.map((label) => (
          <span key={label} className="h-[3px] w-1.5 rounded-full" style={{ backgroundColor: resolveCategoryColor(label, categoryColor) }} />
        ))}
      </span>
    )
  }

  return (
    <section
      aria-label={t('calendar.aria')}
      className={`select-none rounded-[var(--radius-bento)] border border-[var(--color-line)] bg-[var(--color-surface)] p-4 ${className}`}
    >
      {/* 顶部：月份标题 + 翻月箭头 + 「今天」胶囊 */}
      <div className="flex items-center justify-between">
        <span className="text-t3 font-semibold text-ink">
          {t('calendar.monthTitle', { year: view.year, month: t(`calendar.month.${view.month}`) })}
        </span>
        <div className="flex items-center gap-1">
          <button type="button" aria-label={t('calendar.prevMonth')} title={t('calendar.prevMonth')} className="icon-btn focus-ring h-6 w-6 text-t5 font-semibold" onClick={() => changeMonth(-1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M10 3.5 5.5 8l4.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" aria-label={t('calendar.nextMonth')} title={t('calendar.nextMonth')} className="icon-btn focus-ring h-6 w-6 text-t5 font-semibold" onClick={() => changeMonth(1)}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M6 3.5 10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            type="button" title={t('calendar.backToToday')}
            className={`chip-btn focus-ring ml-1 text-t5 font-semibold ${selected === todayKey ? 'chip-btn-active' : 'text-ink-soft'}`}
            onClick={goToday}
          >{t('nav.today')}</button>
        </div>
      </div>

      {/* 星期表头：随 firstDayOfWeek 起始（默认周一） */}
      <div className="mb-1 grid grid-cols-7 gap-1">
        {weekLabels.map((label, i) => (
          <div key={`${label}-${i}`} className="flex h-5 items-center justify-center text-t5 font-semibold text-ink-soft">{label}</div>
        ))}
      </div>

      {/* 月视图网格：翻月时轻微淡入 / 滑动过渡（无硬切） */}
      <div className={`grid grid-cols-7 gap-1 ${gridMotionClass}`}>
        {cells.map((cell) => {
          const info = marks?.[cell.key]
          const hasMark = !!info && info.count > 0
          return (
            <button
              key={cell.key} type="button" className={dayClass(cell, hasMark)}
              aria-pressed={cell.key === selected} aria-current={cell.key === todayKey ? 'date' : undefined}
              title={hasMark ? t('calendar.dayPending', { date: cell.key, count: info?.count ?? 0 }) : cell.key}
              onClick={() => onSelect(cell.key)}
            >
              <span>{cell.day}</span>
              {renderBars(cell.key)}
            </button>
          )
        })}
      </div>
    </section>
  )
}
