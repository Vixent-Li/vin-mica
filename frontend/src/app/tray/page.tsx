'use client'

/**
 * 托盘唤醒的快捷小窗（Phase 7：TanStack Query 数据面）：
 * 外观与窗口控制 / 全局检索 / 软删除回收站 / 底部操作栏。
 * 失焦 300ms 自动隐藏（Phase 1 裁定），实例常驻不销毁。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

import Logo from '@/components/Logo'
import { IconExit, IconExport, IconMoon, IconSun } from '@/components/icons'
import { useToast } from '@/components/Toast'
import { FONT_LABELS, FONT_PRESETS, useUiScale } from '@/hooks/useUiScale'
import { useThemeProfile } from '@/hooks/useThemeProfile'
import { bridge, type SearchResult, type TrashStep, type TrashedProject } from '@/lib/bridge'
import { catVarFor } from '@/lib/constants'
import { LOCALES, useI18n } from '@/lib/i18n'
import { queryKeys, useAppState, useSearch, useTrash, useTrashActions } from '@/lib/queries'

const MATCH_LABEL: Record<SearchResult['match_field'], string> = {
  title: 'search.matchTitle',
  memo: 'search.matchMemo',
  step: 'search.matchStep',
}

function ToggleRow(props: { label: string; checked: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      onClick={props.onChange}
      className="flex w-full items-center justify-between py-[7px] text-t4 font-medium text-ink"
    >
      <span>{props.label}</span>
      <span
        className={`relative h-[18px] w-[34px] rounded-chip border transition-colors duration-soft ease-soft ${
          props.checked ? 'border-transparent bg-accent' : 'border-line bg-[var(--color-surface-2)]'
        }`}
      >
        <span
          className={`absolute top-[2px] h-[12px] w-[12px] rounded-chip bg-[var(--color-surface)] transition-all duration-soft ease-soft ${
            props.checked ? 'left-[18px]' : 'left-[2px]'
          }`}
        />
      </span>
    </button>
  )
}

function TrashRow(props: {
  title: string
  subtitle: string
  color: string
  onRestore: () => void
}) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-2 rounded-sm px-2 py-1.5 hover:bg-[var(--color-surface-2)]">
      <span className="h-2 w-2 shrink-0 rounded-chip" style={{ backgroundColor: props.color }} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-t4 font-medium text-ink">{props.title}</div>
        <div className="truncate text-t5 font-semibold text-ink-soft">{props.subtitle}</div>
      </div>
      <button
        type="button"
        className="chip-btn shrink-0 px-2 py-[3px] text-t5 font-semibold"
        onClick={props.onRestore}
      >
        {t('common.restore')}
      </button>
    </div>
  )
}

export default function TrayPopoverPage() {
  const toast = useToast()
  const qc = useQueryClient()
  const { t, locale, setLocale } = useI18n()
  const { config, mode, paletteId, setProfile } = useThemeProfile()
  const { scale: fontScale, setScale: setFontScale, stepBy: stepFont } = useUiScale()
  const trashActions = useTrashActions()

  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)

  const stateQuery = useAppState()
  const trashQuery = useTrash()
  const searchQuery = useSearch(debounced)

  const state = stateQuery.data ?? null
  const trash = trashQuery.data ?? null
  const results = searchQuery.data ?? []

  const notifyError = useCallback(
    (err: unknown) => {
      toast.show(t('toast.actionFailed', { message: err instanceof Error ? err.message : String(err) }))
    },
    [toast, t],
  )

  /* ---------- 失焦 300ms 自动隐藏 + 唤醒入场动画 ---------- */
  useEffect(() => {
    const onBlur = () => void bridge.notifyTrayBlur().catch(() => undefined)
    const onFocus = () => void bridge.notifyTrayFocus().catch(() => undefined)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)

    window.__vinmicaPopoverShown = () => {
      const el = panelRef.current
      if (!el) return
      el.classList.remove('anim-slide-in')
      void el.offsetWidth // 重置动画帧，让每次唤醒都平滑弹出
      el.classList.add('anim-slide-in')
    }

    return () => {
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
      delete window.__vinmicaPopoverShown
    }
  }, [])

  /* 检索防抖 */
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query), 200)
    return () => window.clearTimeout(timer)
  }, [query])

  /* ---------- 行为（变更后精确失效） ---------- */
  const refreshState = () => void qc.invalidateQueries({ queryKey: queryKeys.appState })

  const toggleMain = async () => {
    try {
      await bridge.toggleMainWindow()
      refreshState()
    } catch (err) {
      notifyError(err)
    }
  }

  const togglePin = async () => {
    if (!state) return
    try {
      await bridge.setAlwaysOnTop(!state.always_on_top)
      refreshState()
    } catch (err) {
      notifyError(err)
    }
  }

  const toggleRollover = async () => {
    if (!state) return
    const next = state.rollover_policy === 'auto' ? 'manual' : 'auto'
    try {
      await bridge.updateSetting('rollover_policy', next)
      refreshState()
      toast.show(next === 'auto' ? t('toast.rolloverAutoOn') : t('toast.rolloverManual'))
    } catch (err) {
      notifyError(err)
    }
  }

  const jumpTo = async (result: SearchResult) => {
    try {
      await bridge.openInMain(result.target_date, result.project_id)
    } catch (err) {
      notifyError(err)
    }
  }

  const restoreProject = (project: TrashedProject) =>
    void trashActions
      .restoreProject(project.id)
      .then(() => toast.show(t('toast.restoredTo', { date: project.target_date })))
      .catch(notifyError)

  const restoreStep = (step: TrashStep) =>
    void trashActions
      .restoreStep(step.id)
      .then(() => toast.show(t('toast.stepRestored')))
      .catch(notifyError)

  const exportBackup = () =>
    void trashActions
      .exportBackup()
      .then((info) => {
        const name = info.path.split(/[\\/]/).pop() ?? info.path
        toast.show(t('toast.backupExported', { name }))
      })
      .catch(notifyError)

  const palettes = config?.palettes ?? []
  const searching = query.trim().length > 0

  return (
    <div
      ref={panelRef}
      className="glass-root anim-slide-in flex h-screen w-screen flex-col overflow-hidden"
    >
      <header className="flex items-center gap-3 px-4 pb-1 pt-3">
        <Logo size="sm" badge={null} />
        <span className="text-t5 font-semibold tracking-[0.22em] text-ink-soft">QUICK</span>
        <div className="flex-1" />
        <button
          type="button"
          className="icon-btn"
          title={mode === 'light' ? t('common.darkMode') : t('common.lightMode')}
          onClick={() => void setProfile(mode === 'light' ? 'dark' : 'light', paletteId)}
        >
          {mode === 'light' ? <IconMoon /> : <IconSun />}
        </button>
      </header>

      <div className="flex items-center gap-2 px-4 pb-2">
        <span className="text-t5 font-semibold tracking-[0.18em] text-ink-soft">{t('tray.paletteLabel')}</span>
        {palettes.map((palette) => {
          const active = palette.id === paletteId
          return (
            <button
              key={palette.id}
              type="button"
              title={palette.name}
              aria-label={t('tray.paletteAria', { name: palette.name })}
              onClick={() => void setProfile(mode, palette.id)}
              className="h-4 w-4 rounded-chip transition-all duration-soft ease-soft hover:scale-110"
              style={{
                backgroundColor: palette.dot,
                opacity: active ? 1 : 0.5,
                boxShadow: active
                  ? `0 0 0 2px var(--color-surface), 0 0 0 3.5px ${palette.dot}`
                  : 'none',
              }}
            />
          )
        })}
        <span className="ml-auto text-t5 font-semibold text-ink-soft">
          {palettes.find((p) => p.id === paletteId)?.name ?? ''}
        </span>
      </div>

      {/* 语言切换（紧凑两胶囊） */}
      <div className="flex items-center gap-2 px-4 pb-2">
        <span className="text-t5 font-semibold tracking-[0.18em] text-ink-soft">{t('tray.language')}</span>
        {LOCALES.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={item.id === locale}
            onClick={() => void setLocale(item.id)}
            className={`chip-btn px-2 py-[3px] text-t5 font-semibold ${
              item.id === locale ? 'chip-btn-active' : 'text-ink-soft'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <section className="mx-4 rounded-bento border border-line bg-surface px-3 py-1">
        <ToggleRow
          label={t('tray.showMain')}
          checked={state?.main_visible ?? true}
          onChange={() => void toggleMain()}
        />
        <ToggleRow
          label={t('common.alwaysOnTop')}
          checked={state?.always_on_top ?? false}
          onChange={() => void togglePin()}
        />
        <ToggleRow
          label={t('common.rollover')}
          checked={(state?.rollover_policy ?? 'auto') === 'auto'}
          onChange={() => void toggleRollover()}
        />
      </section>

      {/* 字号调节（A- / A+ 与 4 档） */}
      <div className="mx-4 mt-2 flex items-center gap-2">
        <span className="text-t5 font-semibold tracking-[0.18em] text-ink-soft">{t('common.fontSize')}</span>
        <button
          type="button"
          className="chip-btn px-2.5 py-[3px] text-t5 font-semibold"
          onClick={() => stepFont(-1)}
        >
          A-
        </button>
        {FONT_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setFontScale(preset)}
            className={`chip-btn px-2 py-[3px] text-t5 font-semibold ${
              Math.abs(fontScale - preset) < 0.01 ? 'chip-btn-active' : 'text-ink-soft'
            }`}
          >
            {FONT_LABELS[String(preset)]}
          </button>
        ))}
        <button
          type="button"
          className="chip-btn px-2.5 py-[3px] text-t5 font-semibold"
          onClick={() => stepFont(1)}
        >
          A+
        </button>
        <span className="ml-auto text-t5 font-semibold text-ink-soft">
          {Math.round(fontScale * 100)}%
        </span>
      </div>

      <section className="mx-4 mt-3 flex min-h-0 flex-1 flex-col gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('search.placeholder')}
          className="rounded-bento border border-line bg-surface px-3 py-2 text-t4 font-medium text-ink outline-none placeholder:text-ink-soft focus-ring"
        />

        {searching ? (
          <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
            <div className="px-1 text-t5 font-semibold tracking-[0.22em] text-ink-soft">
              {t('search.resultsCount', { count: results.length })}
            </div>
            {results.map((result) => (
              <button
                key={`${result.project_id}-${result.match_field}`}
                type="button"
                onClick={() => void jumpTo(result)}
                className="flex flex-col gap-1 rounded-sm px-2 py-1.5 text-left hover:bg-[var(--color-surface-2)]"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-chip"
                    style={{ backgroundColor: catVarFor(result.category_tag) }}
                  />
                  <span className="flex-1 truncate text-t4 font-medium text-ink">
                    {result.title}
                  </span>
                  <span className="shrink-0 text-t5 font-semibold text-ink-soft">
                    {result.target_date}
                  </span>
                </div>
                <div className="truncate px-4 text-t5 font-semibold text-ink-soft">
                  {t(MATCH_LABEL[result.match_field])} · {result.match_text}
                </div>
              </button>
            ))}
            {results.length === 0 ? (
              <div className="px-2 py-6 text-center text-t4 text-ink-soft">{t('search.noResults')}</div>
            ) : null}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
            <div className="px-1 text-t5 font-semibold tracking-[0.22em] text-ink-soft">
              {t('trash.title')}
            </div>
            {(trash?.projects ?? []).map((project) => (
              <TrashRow
                key={`p-${project.id}`}
                title={project.title}
                subtitle={t('trash.projectSubtitle', {
                  date: project.target_date,
                  count: project.step_count,
                })}
                color={catVarFor(project.category_tag)}
                onRestore={() => restoreProject(project)}
              />
            ))}
            {(trash?.steps ?? []).map((step) => (
              <TrashRow
                key={`s-${step.id}`}
                title={step.content}
                subtitle={t('trash.stepSubtitle', { title: step.project_title })}
                color="var(--color-ink-soft)"
                onRestore={() => restoreStep(step)}
              />
            ))}
            {(trash?.projects.length ?? 0) + (trash?.steps.length ?? 0) === 0 ? (
              <div className="px-2 py-6 text-center text-t4 text-ink-soft">
                {t('trash.empty')}
              </div>
            ) : null}
          </div>
        )}
      </section>

      <footer className="flex items-center gap-2 border-t border-line px-4 py-3">
        <button
          type="button"
          className="chip-btn flex flex-1 items-center justify-center gap-1.5 py-2 text-t5 font-semibold"
          onClick={exportBackup}
        >
          <IconExport size={14} />
          {t('tray.exportBackup')}
        </button>
        <button
          type="button"
          className="chip-btn flex items-center justify-center gap-1.5 px-3 py-2 text-t5 font-semibold text-danger"
          onClick={() => void bridge.quitApp().catch(notifyError)}
        >
          <IconExit size={14} />
          {t('tray.quit')}
        </button>
      </footer>
    </div>
  )
}
