'use client'

/**
 * 设置中心 / Settings Center
 * - 全屏 Glass 抽屉：半透明深色遮罩（唯一一处 backdrop-blur）+ 居中圆角大卡片（内部滚动）；
 * - 打开/关闭带 opacity + 轻微上移的平滑过渡，点遮罩或 Esc 关闭（回调 onClose）；
 * - 分区：外观 / 窗口 / 行为 / 数据，全部收拢自右上角散落的设置项；
 * - 红线：禁原生 alert/confirm、禁大面积 blur、禁外部资源与新依赖、TS 严格无 any。
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import AlarmPanel from './AlarmPanel'
import { APP_VERSION } from './AboutDialog'
import { useThemeProfile } from '@/hooks/useThemeProfile'
import { useUiScale } from '@/hooks/useUiScale'
import { bridge, type UpdateInfo } from '@/lib/bridge'
import { LOCALES, useI18n } from '@/lib/i18n'

export interface SettingsCenterProps {
  open: boolean
  onClose: () => void
  /** 渲染形态：modal = 弹窗（默认）；view = 主界面视图（universal-standards.md §8） */
  variant?: 'modal' | 'view'
  /** 打开「关于」窗口（设置页底部固定入口） */
  onOpenAbout?: () => void
  /** 快捷入口：打开时自动展开「新建闹钟」表单 */
  alarmCreate?: boolean
  /** 检查发现新版时上抛（由主界面挂自动更新对话框） */
  onUpdateFound?: (info: UpdateInfo) => void
}

/** 关闭按钮行为取值（空串 = 每次询问） */
const CLOSE_BEHAVIORS: ReadonlyArray<{ value: string; labelKey: string }> = [
  { value: '', labelKey: 'settings.closeAsk' },
  { value: 'tray', labelKey: 'settings.closeTray' },
  { value: 'quit', labelKey: 'settings.closeQuit' },
]

/** 界面密度三档（与 useUiScale.setDensity 契约一致） */
const DENSITY_PRESETS: ReadonlyArray<{ value: number; labelKey: string }> = [
  { value: 0.85, labelKey: 'settings.densityCompact' },
  { value: 1, labelKey: 'settings.densityStandard' },
  { value: 1.18, labelKey: 'settings.densityLoose' },
]

/** 字号四档（0.8~1.5 区间内） */
const FONT_PRESETS: ReadonlyArray<{ value: number; labelKey: string }> = [
  { value: 0.9, labelKey: 'settings.fontCompact' },
  { value: 1, labelKey: 'settings.fontStandard' },
  { value: 1.15, labelKey: 'settings.fontComfort' },
  { value: 1.3, labelKey: 'settings.fontLarge' },
]

/** 分区小标题（字阶 t5 + 字距角标风格） */
function SectionTitle(props: { children: ReactNode }) {
  return (
    <h3 className="px-1 text-t5 font-semibold tracking-[0.18em] text-ink-soft">{props.children}</h3>
  )
}

/** 设置行：左侧说明 + 右侧控件（控件过多时自动换行） */
function Row(props: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line py-3 first:border-t-0">
      <div className="min-w-[96px]">
        <div className="text-t4 font-medium text-ink">{props.label}</div>
        {props.hint ? <div className="text-t5 font-semibold text-ink-soft">{props.hint}</div> : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">{props.children}</div>
    </div>
  )
}

/** 胶囊单选（chip-btn / chip-btn-active） */
function Chip(props: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      className={`chip-btn px-2.5 py-[5px] text-t5 font-semibold ${
        props.active ? 'chip-btn-active' : 'text-ink-soft'
      }`}
      onClick={props.onClick}
    >
      {props.label}
    </button>
  )
}

/** 色板圆点（选中加双环高亮：accent 描边 + surface 间隙环） */
function ColorDot(props: {
  color: string
  name: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      title={props.name}
      aria-label={props.name}
      aria-pressed={props.active}
      className={`h-6 w-6 rounded-chip transition-all duration-soft ease-soft hover:scale-110 ${
        props.active
          ? 'ring-2 ring-[var(--color-accent)] ring-offset-2 ring-offset-[var(--color-surface)]'
          : ''
      }`}
      style={{ backgroundColor: props.color }}
      onClick={props.onClick}
    />
  )
}

/** 开关行（胶囊滑块，组件内自绘） */
function ToggleRow(props: {
  label: string
  hint?: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-line py-3 first:border-t-0">
      <div>
        <div className="text-t4 font-medium text-ink">{props.label}</div>
        {props.hint ? <div className="text-t5 font-semibold text-ink-soft">{props.hint}</div> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={props.checked}
        aria-label={props.label}
        className={`relative h-[18px] w-[34px] shrink-0 rounded-chip border transition-all duration-soft ease-jelly ${
          props.checked
            ? 'border-transparent bg-[var(--color-accent)]'
            : 'border-line bg-[var(--color-surface-2)]'
        }`}
        onClick={() => props.onChange(!props.checked)}
      >
        <span
          className={`absolute top-[2px] h-[12px] w-[12px] rounded-chip bg-[var(--color-surface)] transition-all duration-soft ease-jelly ${
            props.checked ? 'left-[18px]' : 'left-[2px]'
          }`}
        />
      </button>
    </div>
  )
}

export default function SettingsCenter(props: SettingsCenterProps) {
  const { t, locale, setLocale } = useI18n()
  const { config, mode, paletteId, uiSchemeId, setProfile, setUiScheme } = useThemeProfile()
  const { scale, setScale, stepBy, density, setDensity } = useUiScale()

  // 抽屉挂载 + 过渡状态（关闭时保留 DOM 一拍以便淡出）
  const [mounted, setMounted] = useState(false)
  const [shown, setShown] = useState(false)

  // 窗口 / 行为设置项（初始值来自 getAppState）
  const [closeBehavior, setCloseBehavior] = useState('')
  const [alwaysOnTop, setAlwaysOnTop] = useState(false)
  const [rolloverPolicy, setRolloverPolicy] = useState<'auto' | 'manual'>('auto')

  // 自动更新（docs/update-design.md §5-5：更新可关，偏好存 app_settings）
  const [autoUpdate, setAutoUpdate] = useState(true)
  const [updateStatus, setUpdateStatus] = useState('')
  const [checking, setChecking] = useState(false)

  useEffect(() => {
    if (!props.open) return
    let alive = true
    void bridge
      .getSettings()
      .then((settings) => {
        if (alive) setAutoUpdate(settings['ui.autoUpdate'] !== '0')
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [props.open])

  const handleToggleAutoUpdate = (next: boolean) => {
    setAutoUpdate(next)
    void bridge.updateSetting('ui.autoUpdate', next ? '1' : '0').catch(() => undefined)
  }

  const handleCheckUpdate = () => {
    setChecking(true)
    setUpdateStatus(t('update.checking'))
    void bridge
      .checkUpdate()
      .then((info) => {
        if (info.has_update) {
          setUpdateStatus(t('update.foundTitle', { version: info.latest }))
          props.onUpdateFound?.(info)
        } else {
          setUpdateStatus(t('update.upToDate'))
        }
      })
      .catch((err: unknown) => {
        setUpdateStatus(t('update.failed', { message: String(err instanceof Error ? err.message : err).replace(/^[A-Za-z_]+Error:\s*/, '') }))
      })
      .finally(() => setChecking(false))
  }

  // 本地轻提示（2 秒淡出小胶囊，替代原生 alert）
  const [toast, setToast] = useState<{ text: string; leaving: boolean } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    setToast({ text, leaving: false })
    toastTimer.current = setTimeout(() => {
      setToast((cur) => (cur ? { ...cur, leaving: true } : cur))
      leaveTimer.current = setTimeout(() => setToast(null), 220)
    }, 2000)
  }, [])

  // 打开 / 关闭的平滑过渡（opacity + 轻微上移）
  useEffect(() => {
    if (props.open) {
      setMounted(true)
      const timer = setTimeout(() => setShown(true), 20)
      return () => clearTimeout(timer)
    }
    setShown(false)
    const timer = setTimeout(() => setMounted(false), 240)
    return () => clearTimeout(timer)
  }, [props.open])

  // Esc 关闭
  useEffect(() => {
    if (!props.open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        props.onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [props.open, props.onClose])

  // 每次打开拉取窗口 / 行为设置项初值
  useEffect(() => {
    if (!props.open) return
    let alive = true
    void (async () => {
      try {
        const state = await bridge.getAppState()
        if (!alive) return
        setCloseBehavior(state.close_behavior ?? '')
        setAlwaysOnTop(Boolean(state.always_on_top))
        setRolloverPolicy(state.rollover_policy === 'auto' ? 'auto' : 'manual')
      } catch {
        // 拉取失败保持默认值，不打扰用户
      }
    })()
    return () => {
      alive = false
    }
  }, [props.open])

  // 卸载时清理轻提示计时器
  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
    }
  }, [])

  // —— 事件处理 ——

  /** 明暗模式切换（保留当前底色方案） */
  const handleMode = (next: 'light' | 'dark') => {
    void setProfile(next, paletteId)
  }

  /** 应用主题配色切换 */
  const handleUiScheme = (id: string) => {
    void setUiScheme(id)
  }

  /** 底色方案切换（保留当前明暗模式） */
  const handlePalette = (id: string) => {
    void setProfile(mode, id)
  }

  /** 关闭按钮行为（乐观更新，失败静默） */
  const handleCloseBehavior = (value: string) => {
    setCloseBehavior(value)
    void bridge.updateSetting('close_behavior', value).catch(() => undefined)
  }

  /** 窗口置顶（以桥接返回值为准） */
  const handleAlwaysOnTop = () => {
    void bridge
      .setAlwaysOnTop(!alwaysOnTop)
      .then((res) => setAlwaysOnTop(Boolean(res.on_top)))
      .catch(() => undefined)
  }

  /** 自动顺延（跨日结转，乐观更新，失败静默） */
  const handleRollover = (next: boolean) => {
    const policy: 'auto' | 'manual' = next ? 'auto' : 'manual'
    setRolloverPolicy(policy)
    void bridge.updateSetting('rollover_policy', policy).catch(() => undefined)
  }

  /** 导出数据库备份（成功后本地轻提示文件名） */
  const handleExport = () => {
    void bridge
      .exportBackup()
      .then((info) => {
        const name = info.path.split(/[\\/]/).filter(Boolean).pop() ?? info.path
        showToast(t('settings.exported', { name }))
      })
      .catch(() => showToast(t('settings.exportFailed')))
  }

  /** 收起到托盘并关闭设置 */
  const handleHideToTray = () => {
    void bridge
      .hideToTray()
      .catch(() => false)
      .finally(() => props.onClose())
  }

  if (!mounted) return null

  const schemes = config?.ui_schemes ?? []
  const palettes = config?.palettes ?? []
  const activeScheme = schemes.find((s) => s.id === uiSchemeId) ?? null
  const activePalette = palettes.find((p) => p.id === paletteId) ?? null

  const isView = props.variant === 'view'

  const panel = (
          <>
          {/* 顶部：标题 + 关闭按钮 */}
          <header className="flex items-center justify-between gap-4 px-6 pb-4 pt-5">
            <h2 className="text-t2 font-semibold text-ink">
              {t('settings.title')} <span className="text-ink-soft">{t('settings.titleSuffix')}</span>
            </h2>
            <button
              type="button"
              className="icon-btn shrink-0"
              aria-label={t('settings.closeAria')}
              onClick={props.onClose}
            >
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path
                  d="M4 4l8 8M12 4l-8 8"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </header>

          {/* 内容分区（内部滚动） */}
          <div className="flex-1 space-y-6 overflow-y-auto px-6 pb-6 pt-1">
            {/* 外观 Appearance */}
            <section className="space-y-3">
              <SectionTitle>{t('settings.appearance')}</SectionTitle>
              <div className="bento-card px-4 py-1">
                <Row label={t('settings.mode')}>
                  <Chip label={t('settings.modeDay')} active={mode === 'light'} onClick={() => handleMode('light')} />
                  <Chip label={t('settings.modeNight')} active={mode === 'dark'} onClick={() => handleMode('dark')} />
                </Row>

                <Row label={t('settings.uiScheme')}>
                  <div className="flex items-center gap-2.5">
                    {schemes.map((scheme) => (
                      <ColorDot
                        key={scheme.id}
                        color={scheme.dot}
                        name={scheme.name}
                        active={scheme.id === uiSchemeId}
                        onClick={() => handleUiScheme(scheme.id)}
                      />
                    ))}
                  </div>
                  <span className="ml-1 text-t5 font-semibold text-ink-soft">
                    {activeScheme?.name ?? t('common.default')}
                  </span>
                </Row>

                <Row label={t('settings.palette')}>
                  <div className="flex items-center gap-2.5">
                    {palettes.map((palette) => (
                      <ColorDot
                        key={palette.id}
                        color={palette.dot}
                        name={palette.name}
                        active={palette.id === paletteId}
                        onClick={() => handlePalette(palette.id)}
                      />
                    ))}
                  </div>
                  <span className="ml-1 text-t5 font-semibold text-ink-soft">
                    {activePalette?.name ?? t('common.default')}
                  </span>
                </Row>

                <Row label={t('settings.density')}>
                  {DENSITY_PRESETS.map((item) => (
                    <Chip
                      key={item.value}
                      label={t(item.labelKey)}
                      active={Math.abs(density - item.value) < 0.01}
                      onClick={() => void setDensity(item.value)}
                    />
                  ))}
                </Row>

                <Row label={t('common.fontSize')}>
                  <button
                    type="button"
                    className="chip-btn px-2.5 py-[5px] text-t5 font-semibold text-ink-soft"
                    aria-label={t('settings.fontSmaller')}
                    onClick={() => void stepBy(-1)}
                  >
                    A-
                  </button>
                  <span className="min-w-[48px] text-center text-t5 font-semibold text-ink">
                    {Math.round(scale * 100)}%
                  </span>
                  <button
                    type="button"
                    className="chip-btn px-2.5 py-[5px] text-t5 font-semibold text-ink-soft"
                    aria-label={t('settings.fontLarger')}
                    onClick={() => void stepBy(1)}
                  >
                    A+
                  </button>
                  <span className="mx-1 h-4 border-l border-line" aria-hidden="true" />
                  {FONT_PRESETS.map((item) => (
                    <Chip
                      key={item.value}
                      label={t(item.labelKey)}
                      active={Math.abs(scale - item.value) < 0.01}
                      onClick={() => void setScale(item.value)}
                    />
                  ))}
                </Row>

                {/* 语言切换 */}
                <Row label={t('settings.language')}>
                  {LOCALES.map((item) => (
                    <Chip
                      key={item.id}
                      label={item.label}
                      active={item.id === locale}
                      onClick={() => void setLocale(item.id)}
                    />
                  ))}
                </Row>
              </div>
            </section>

            {/* 窗口 Window */}
            <section className="space-y-3">
              <SectionTitle>{t('settings.window')}</SectionTitle>
              <div className="bento-card px-4 py-1">
                <Row label={t('settings.closeBehavior')}>
                  {CLOSE_BEHAVIORS.map((item) => (
                    <Chip
                      key={item.value}
                      label={t(item.labelKey)}
                      active={closeBehavior === item.value}
                      onClick={() => handleCloseBehavior(item.value)}
                    />
                  ))}
                </Row>
                <ToggleRow
                  label={t('common.alwaysOnTop')}
                  hint={t('settings.alwaysOnTopHint')}
                  checked={alwaysOnTop}
                  onChange={() => handleAlwaysOnTop()}
                />
              </div>
            </section>

            {/* 行为 Behavior */}
            <section className="space-y-3">
              <SectionTitle>{t('settings.behavior')}</SectionTitle>
              <div className="bento-card px-4 py-1">
                <ToggleRow
                  label={t('common.rollover')}
                  hint={t('settings.rolloverHint')}
                  checked={rolloverPolicy === 'auto'}
                  onChange={handleRollover}
                />
              </div>
            </section>

            {/* 数据 Data */}
            {/* 闹钟与音效（Phase 8）：闹钟列表 / 新建 / 音效试听与自定义上传 */}
            <section className="space-y-3">
              <SectionTitle>{t('settings.alarmsSounds')}</SectionTitle>
              <AlarmPanel autoCreate={props.alarmCreate} />
            </section>

            <section className="space-y-3">
              <SectionTitle>{t('settings.data')}</SectionTitle>
              <div className="bento-card px-4 py-1">
                <Row label={t('settings.backup')} hint={t('settings.backupHint')}>
                  <button
                    type="button"
                    className="chip-btn px-3.5 py-[7px] text-t5 font-semibold"
                    onClick={handleExport}
                  >
                    {t('settings.exportBackup')}
                  </button>
                </Row>
                <Row label={t('settings.hideRow')} hint={t('settings.hideRowHint')}>
                  <button
                    type="button"
                    className="chip-btn px-3.5 py-[7px] text-t5 font-semibold"
                    onClick={handleHideToTray}
                  >
                    {t('settings.hideToTray')}
                  </button>
                </Row>
              </div>
            </section>

            {/* 软件更新（GitHub Releases 通道 A，docs/update-design.md） */}
            <section className="space-y-3">
              <SectionTitle>{t('update.title')}</SectionTitle>
              <div className="bento-card px-4 py-1">
                <Row
                  label={t('update.currentVersion', { version: APP_VERSION })}
                  hint={updateStatus || t('update.autoCheckHint')}
                >
                  <button
                    type="button"
                    className="chip-btn px-3.5 py-[7px] text-t5 font-semibold"
                    onClick={handleCheckUpdate}
                    disabled={checking}
                  >
                    {checking ? t('update.checking') : t('update.checkNow')}
                  </button>
                </Row>
                <ToggleRow
                  label={t('update.autoCheck')}
                  hint={t('update.autoCheckHint')}
                  checked={autoUpdate}
                  onChange={handleToggleAutoUpdate}
                />
              </div>
            </section>

            {/* 关于（universal-standards.md §8.3：设置页底部固定「关于」入口） */}
            <section className="space-y-3">
              <SectionTitle>{t('about.title')}</SectionTitle>
              <div className="bento-card px-4 py-1">
                <Row label={t('about.title')} hint={t('about.builtOn')}>
                  <button
                    type="button"
                    className="chip-btn px-3.5 py-[7px] text-t5 font-semibold"
                    onClick={() => props.onOpenAbout?.()}
                  >
                    {t('about.open')}
                  </button>
                </Row>
              </div>
            </section>
          </div>

          {/* 本地轻提示（2 秒淡出，替代原生 alert） */}
          {toast ? (
            <div
              className={`pointer-events-none absolute bottom-7 left-1/2 -translate-x-1/2 rounded-chip border border-line glass-surface px-4 py-2 text-t5 font-semibold text-ink shadow-[var(--shadow-soft)] transition-opacity duration-soft ease-soft ${
                toast.leaving ? 'opacity-0' : 'opacity-100'
              }`}
              role="status"
            >
              {toast.text}
            </div>
          ) : null}
          </>
  )

  if (isView) {
    return (
      <div className="relative h-full" role="region" aria-label={t('settings.aria')}>
        <div className="mx-auto flex h-full w-full max-w-[1100px] flex-col">{panel}</div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={t('settings.aria')}>
      {/* 半透明深色遮罩（唯一一处 backdrop-blur）：点击关闭 */}
      <div
        className={`absolute inset-0 bg-scrim backdrop-blur-[10px] transition-opacity duration-soft ease-soft ${
          shown ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={props.onClose}
      />

      {/* 居中玻璃面板：opacity + 轻微上移 + 微缩放过渡 */}
      <div className="relative flex h-full w-full items-center justify-center p-6">
        <div
          className={`flex max-h-[86vh] w-full max-w-[720px] flex-col overflow-hidden rounded-bento border border-line glass-surface glass-edge-liquid shadow-[var(--shadow-soft)] transition-all duration-soft ease-jelly ${
            shown ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-3 scale-[0.98] opacity-0'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {panel}
        </div>
      </div>
    </div>
  )
}
