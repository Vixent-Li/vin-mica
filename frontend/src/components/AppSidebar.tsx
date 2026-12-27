'use client'

/**
 * 家族界面骨架左侧栏（universal-standards.md §8.2 二版终形态 + 用户七条交互细则）：
 * ① 品牌区（LOGO 点击回今天 + 收起/展开钮） ② 明暗/中英（二选分段钮；收起态单钮循环）
 * ③ 时间栏（时分秒 > 年月日 > 精简常用时区下拉，时区持久化 ui.timezone）
 * ④ 功能块（今天/明天/后天日期捷径 + 设置入口） ⑤ 分割线 + 实况信息栏（数据库/API 状态灯真探测 + 版本/存储/版权）
 * 固定宽 280px / 收起 68px（收起态图标化 + hover 延迟悬浮标题，禁原生 title）。
 * 槽位结构与顺序属 L1（§8.4 固定）；色板/圆角/宽度取 vin-mica-glass（L2 自由）。
 */
import { useEffect, useRef, useState } from 'react'

import { bridge } from '@/lib/bridge'
import { addDays, formatFullCN, relativeLabel, todayISO } from '@/lib/dates'
import { LANG_LABELS, useI18n, type Lang } from '@/lib/i18n'
import type { ThemeMode } from '@/lib/types'
import Logo from './Logo'
import {
  IconChevronsLeft,
  IconChevronsRight,
  IconClock,
  IconMoon,
  IconSettings,
  IconSun,
} from './icons'

interface AppSidebarProps {
  selected: string
  theme: ThemeMode
  lang: Lang
  timezone: string
  collapsed: boolean
  settingsActive: boolean
  onSelectDate: (date: string) => void
  onSetTheme: (mode: ThemeMode) => void
  onSetLang: (lang: Lang) => void
  onTimezoneChange: (tz: string) => void
  onCollapsedChange: (collapsed: boolean) => void
  onOpenSettings: () => void
}

/** 固定宽度（2026-12-28 用户裁定：废除拖拽调宽，固定宽 + 收起，不搞花活） */
export const SIDEBAR_WIDTH = 280
export const SIDEBAR_WIDTH_COLLAPSED = 68

const QUICK_OFFSETS = [0, 1, 2]
const QUICK_LABEL_KEYS = ['nav.today', 'nav.tomorrow', 'nav.dayAfter']

/** 精简常用时区（§8.2 七条 2：约 15 个经典时区；当前时区不在列时补在首位） */
const COMMON_ZONES = [
  'Asia/Shanghai',
  'Asia/Hong_Kong',
  'Asia/Taipei',
  'Asia/Tokyo',
  'Asia/Seoul',
  'Asia/Singapore',
  'Asia/Kolkata',
  'Europe/London',
  'Europe/Paris',
  'Europe/Moscow',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
  'UTC',
]

/** 自绘时区下拉（玻璃风，替代原生 select；点击外部/Esc 关闭） */
function TimezoneSelect(props: {
  value: string
  options: string[]
  onChange: (tz: string) => void
  ariaLabel: string
}) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="tz-select" ref={boxRef}>
      <button
        type="button"
        className={open ? 'tz-select__btn tz-select__btn--open' : 'tz-select__btn'}
        aria-label={props.ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="font-mono">{props.value}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
          <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ul className="tz-select__menu" role="listbox" aria-label={props.ariaLabel}>
          {props.options.map((tz) => (
            <li
              key={tz}
              role="option"
              aria-selected={tz === props.value}
              className={tz === props.value ? 'tz-select__item tz-select__item--active' : 'tz-select__item'}
              onClick={() => {
                props.onChange(tz)
                setOpen(false)
              }}
            >
              {tz}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** ③ 时间栏：时分秒大字 > 年月日 > 时区下拉（§8.2 七条 2 三级字号） */
function TimeStrip(props: { timezone: string; onTimezoneChange: (tz: string) => void }) {
  const { t, locale } = useI18n()
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [])

  const zones = COMMON_ZONES.includes(props.timezone) ? COMMON_ZONES : [props.timezone, ...COMMON_ZONES]
  const loc = locale === 'zh-CN' ? 'zh-CN' : 'en-US'
  const fmtDate = (d: Date) => {
    try {
      return new Intl.DateTimeFormat(loc, {
        timeZone: props.timezone,
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(d)
    } catch {
      return d.toLocaleDateString(loc)
    }
  }
  const fmtTime = (d: Date) => {
    try {
      return new Intl.DateTimeFormat(loc, {
        timeZone: props.timezone,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(d)
    } catch {
      return d.toLocaleTimeString(loc)
    }
  }

  return (
    <div className="time-strip">
      <div className="time-strip__time font-mono">{now ? fmtTime(now) : '--:--:--'}</div>
      <div className="time-strip__date">{now ? fmtDate(now) : ''}</div>
      <TimezoneSelect
        value={props.timezone}
        options={zones}
        onChange={props.onTimezoneChange}
        ariaLabel={t('sidebar.timezone')}
      />
    </div>
  )
}

/** ⑤ 实况信息栏：数据库/API 状态灯（真探测约 10s）+ 版本/存储/版权（取自 /api/health 真信息） */
function SystemBlock(props: { collapsed: boolean }) {
  const { t } = useI18n()
  const [state, setState] = useState<{ db: boolean | null; api: boolean | null }>({
    db: null,
    api: null,
  })
  const [info, setInfo] = useState<{ version: string; storage: string } | null>(null)

  useEffect(() => {
    let alive = true
    const probe = async () => {
      // 数据库通道：桥接真读 app_settings 表
      let db = false
      try {
        await bridge.getSettings()
        db = true
      } catch {
        db = false
      }
      // API 通道：内嵌静态服务 /api/health（版本/存储真信息同源返回）
      let api = false
      try {
        const resp = await fetch('/api/health', { cache: 'no-store' })
        api = resp.ok
        if (resp.ok) {
          const data = (await resp.json()) as { version?: string; storage?: string }
          if (alive) setInfo({ version: data.version ?? '—', storage: data.storage ?? '—' })
        }
      } catch {
        api = false
      }
      if (!api && typeof window !== 'undefined' && !window.pywebview) {
        api = db // 浏览器 Dev Mock 预览：无内嵌服务，接口通道跟随数据通道
      }
      if (alive) setState({ api, db })
    }
    void probe()
    const timer = setInterval(() => void probe(), 10000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [])

  const lamp = (ok: boolean | null) =>
    ok === null
      ? 'status-lamp status-lamp--pending'
      : ok
        ? 'status-lamp status-lamp--ok'
        : 'status-lamp status-lamp--err'

  return (
    <div className="system-block">
      <div
        className="system-block__row"
        data-tip={state.db === null ? t('sidebar.db') : state.db ? t('sidebar.dbOk') : t('sidebar.dbErr')}
      >
        <span className={lamp(state.db)} aria-hidden />
        {!props.collapsed && <span>{t('sidebar.db')}</span>}
      </div>
      <div
        className="system-block__row"
        data-tip={state.api === null ? 'API' : state.api ? t('sidebar.apiOk') : t('sidebar.apiErr')}
      >
        <span className={lamp(state.api)} aria-hidden />
        {!props.collapsed && <span>API</span>}
      </div>
      {!props.collapsed && (
        <>
          <div className="system-block__meta">
            {t('sidebar.version', { version: info?.version ?? '—' })}
          </div>
          <div className="system-block__meta">{info?.storage ?? '—'}</div>
          <div className="system-block__meta">© 2026 VINLAB</div>
        </>
      )}
    </div>
  )
}

export default function AppSidebar(props: AppSidebarProps) {
  const { t, locale } = useI18n()
  const today = todayISO()

  return (
    <aside
      className={`glass-sidebar app-sidebar relative z-20 flex shrink-0 flex-col border-r border-line ${
        props.collapsed ? 'app-sidebar--collapsed' : ''
      }`}
      style={{ width: props.collapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH }}
      onMouseUp={() => void bridge.saveWindowBounds().catch(() => undefined)}
    >
      {/* ① 品牌区：LOGO 点击回今天；收起态只显图形标；右端收起/展开钮 */}
      <div className="app-sidebar__brand pywebview-drag-region">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            className="app-sidebar__logo no-drag"
            onClick={() => props.onSelectDate(today)}
            aria-label="VIN-Mica"
          >
            <Logo size={props.collapsed ? 'md' : 'lg'} badge={null} markOnly={props.collapsed} />
          </button>
          <button
            type="button"
            className="icon-btn no-drag"
            data-tip={props.collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
            aria-label={props.collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
            onClick={() => props.onCollapsedChange(!props.collapsed)}
          >
            {props.collapsed ? <IconChevronsRight /> : <IconChevronsLeft />}
          </button>
        </div>
        {!props.collapsed && <p className="mt-1.5 text-t5 leading-[1.6] text-ink-soft">{t('nav.tagline')}</p>}
      </div>

      {/* ② 明暗 / 中英（二选分段钮；收起态单钮循环） */}
      <div className="app-sidebar__appearance">
        {props.collapsed ? (
          <>
            <button
              type="button"
              className="seg-btn"
              data-tip={t('sidebar.toggleTheme')}
              aria-label={t('sidebar.toggleTheme')}
              onClick={() => props.onSetTheme(props.theme === 'light' ? 'dark' : 'light')}
            >
              {props.theme === 'light' ? <IconMoon size={17} /> : <IconSun size={17} />}
            </button>
            <button
              type="button"
              className="seg-btn"
              data-tip={t('sidebar.toggleLang')}
              aria-label={t('sidebar.toggleLang')}
              onClick={() => props.onSetLang(props.lang === 'zh-CN' ? 'en-US' : 'zh-CN')}
            >
              {LANG_LABELS[props.lang]}
            </button>
          </>
        ) : (
          <>
            <div className="seg-group" role="group" aria-label={t('sidebar.toggleTheme')}>
              <button
                type="button"
                className={props.theme === 'light' ? 'seg-btn seg-btn--active' : 'seg-btn'}
                onClick={() => props.onSetTheme('light')}
              >
                {t('settings.modeDay')}
              </button>
              <button
                type="button"
                className={props.theme === 'dark' ? 'seg-btn seg-btn--active' : 'seg-btn'}
                onClick={() => props.onSetTheme('dark')}
              >
                {t('settings.modeNight')}
              </button>
            </div>
            <div className="seg-group" role="group" aria-label={t('sidebar.toggleLang')}>
              {(['zh-CN', 'en-US'] as Lang[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className={props.lang === item ? 'seg-btn seg-btn--active' : 'seg-btn'}
                  onClick={() => props.onSetLang(item)}
                >
                  {LANG_LABELS[item]}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* ③ 时间栏（收起态退化为时钟图标钮，悬浮标题可看用途） */}
      {props.collapsed ? (
        <button type="button" className="seg-btn seg-btn--wide" data-tip={t('sidebar.clock')} aria-label={t('sidebar.clock')}>
          <IconClock size={17} />
        </button>
      ) : (
        <TimeStrip timezone={props.timezone} onTimezoneChange={props.onTimezoneChange} />
      )}

      {/* ④ 功能块：日期捷径 + 设置入口 */}
      <nav className="app-sidebar__nav">
        {QUICK_OFFSETS.map((offset) => {
          const date = addDays(today, offset)
          const active = date === props.selected
          const label = offset < QUICK_LABEL_KEYS.length ? t(QUICK_LABEL_KEYS[offset]) : relativeLabel(date, locale)
          return (
            <button
              key={date}
              type="button"
              onClick={() => props.onSelectDate(date)}
              data-tip={props.collapsed ? `${label} ${date.slice(5)}` : undefined}
              className={`chip-btn no-drag flex items-center justify-between gap-2 text-t5 font-semibold transition-all duration-soft ease-jelly ${
                active
                  ? props.collapsed
                    ? 'chip-btn-active' // 收起态不叠加流光：::after 与悬浮标题气泡冲突
                    : 'chip-btn-active liquid-shimmer'
                  : 'text-ink-soft'
              }`}
            >
              {props.collapsed ? (
                <span className="font-mono">{date.slice(8)}</span>
              ) : (
                <>
                  <span>{label}</span>
                  <span className="font-mono text-t5 opacity-70">{date.slice(5)}</span>
                </>
              )}
            </button>
          )
        })}
        <button
          type="button"
          onClick={props.onOpenSettings}
          data-tip={props.collapsed ? t('nav.settings') : undefined}
          className={`chip-btn no-drag flex w-full items-center gap-2 text-t5 font-semibold transition-colors duration-soft ease-soft ${
            props.settingsActive ? 'chip-btn-active' : 'text-ink-soft'
          }`}
        >
          <IconSettings />
          {!props.collapsed && t('nav.settings')}
        </button>
        {!props.collapsed && (
          <p className="px-1 text-t5 leading-[1.6] text-ink-soft">{formatFullCN(props.selected, locale)}</p>
        )}
      </nav>

      {/* ⑤ 分割线 + 实况信息栏 */}
      <SystemBlock collapsed={props.collapsed} />
    </aside>
  )
}
