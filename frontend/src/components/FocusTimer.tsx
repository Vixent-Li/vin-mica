'use client'

/**
 * Phase 8：专注计时胶囊（自包含，无 props）。
 * - 未开始：25 / 45 / 自定义分钟三枚胶囊（自定义 5~120 分钟步进）+「开始专注」；
 * - 进行中：剩余时间大字 + 细进度条 +「结束」；
 * - 「今日专注 N 次 · M 分钟」来自 getFocusState()；
 * - window.__vinmicaFocusEnded 时刷新状态并轻提示（浮层与音效由 AlarmRing 负责）。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import { bridge } from '@/lib/bridge'
import { useI18n } from '@/lib/i18n'

/* 桥接契约本地声明（字段与后端一致，避免编译期依赖 bridge.ts 并行改动） */
interface FocusState {
  active: boolean
  ends_at: string | null
  remaining: number // 剩余秒数
  sessions_today: number
  minutes_today: number
}

interface FocusEndedInfo {
  sound_file: string
  title?: string
}

/** 以交叉类型访问广播入口，避免 declare global 与 bridge.ts 重复声明冲突 */
type BroadcastWindow = Window & {
  __vinmicaFocusEnded?: (info: FocusEndedInfo) => void
}

const PRESETS: ReadonlyArray<number | 'custom'> = [25, 45, 'custom']
const CUSTOM_MIN = 5
const CUSTOM_MAX = 120
const CUSTOM_STEP = 5

/** 24 小时制 HH:MM */
function clockLabel(date: Date): string {
  return `${`${date.getHours()}`.padStart(2, '0')}:${`${date.getMinutes()}`.padStart(2, '0')}`
}

/** 剩余秒数：优先 ends_at 推算，回退契约字段 remaining */
function remainingSeconds(state: FocusState, nowMs: number): number {
  if (!state.active) return 0
  if (state.ends_at) {
    const end = Date.parse(state.ends_at)
    if (Number.isFinite(end)) return Math.max(0, Math.floor((end - nowMs) / 1000))
  }
  return Math.max(0, Math.floor(state.remaining))
}

/** mm:ss */
function mmss(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${`${minutes}`.padStart(2, '0')}:${`${seconds}`.padStart(2, '0')}`
}

export default function FocusTimer() {
  const { t } = useI18n()

  const [focus, setFocus] = useState<FocusState | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [preset, setPreset] = useState<number | 'custom'>(25)
  const [customMinutes, setCustomMinutes] = useState(30)

  // 本地轻提示（2 秒淡出小胶囊，替代原生 alert）
  const [toast, setToast] = useState<{ text: string; leaving: boolean } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 进度条分母：本轮起始总秒数（取观察到的最大剩余值，避免刷新回跳）
  const totalRef = useRef(0)

  const showToast = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    setToast({ text, leaving: false })
    toastTimer.current = setTimeout(() => {
      setToast((cur) => (cur ? { ...cur, leaving: true } : cur))
      leaveTimer.current = setTimeout(() => setToast(null), 220)
    }, 2000)
  }, [])

  const refresh = useCallback(async () => {
    try {
      const next = await bridge.getFocusState()
      setFocus(next)
    } catch {
      // 拉取失败保持现状，不打扰用户
    }
  }, [])

  // 挂载拉取状态
  useEffect(() => {
    void refresh()
  }, [refresh])

  // 进行中每秒刷新本地时钟（倒计时 / 进度条）
  useEffect(() => {
    if (!focus?.active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [focus?.active])

  // 本轮总时长（进度条分母）
  useEffect(() => {
    if (focus?.active) {
      const rem = remainingSeconds(focus, Date.now())
      if (rem > 0 && rem > totalRef.current) totalRef.current = rem
    } else {
      totalRef.current = 0
    }
  }, [focus])

  // 后端广播：专注到点 → 刷新状态 + 轻提示（浮层由 AlarmRing 弹出）
  useEffect(() => {
    const win = window as BroadcastWindow
    const onFocusEnded = () => {
      void refresh()
      showToast(t('focus.endedToast'))
    }
    win.__vinmicaFocusEnded = onFocusEnded
    return () => {
      delete win.__vinmicaFocusEnded
    }
  }, [refresh, showToast, t])

  // 卸载清理轻提示计时器
  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
    }
  }, [])

  const start = useCallback(
    async (minutes: number) => {
      try {
        await bridge.startFocus(minutes)
        totalRef.current = 0
        await refresh()
      } catch (err) {
        showToast(t('toast.actionFailed', { message: err instanceof Error ? err.message : String(err) }))
      }
    },
    [refresh, showToast, t],
  )

  const stop = useCallback(async () => {
    try {
      await bridge.stopFocus()
      await refresh()
    } catch (err) {
      showToast(t('toast.actionFailed', { message: err instanceof Error ? err.message : String(err) }))
    }
  }, [refresh, showToast, t])

  const active = focus?.active ?? false
  const remaining = focus ? remainingSeconds(focus, now) : 0
  const total = totalRef.current
  const progress = active && total > 0 ? Math.min(1, Math.max(0, 1 - remaining / total)) : 0

  return (
    <div className="flex flex-col gap-3 rounded-bento border border-line p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-t3 font-semibold text-ink">{t('focus.title')}</h3>
        <div className="text-t5 font-semibold text-ink-soft">
          {t('focus.todayStats', {
            count: focus?.sessions_today ?? 0,
            minutes: focus?.minutes_today ?? 0,
          })}
        </div>
      </div>

      {active ? (
        <div>
          <div className="text-t5 font-semibold tracking-[0.22em] text-ink-soft">{t('focus.running')}</div>

          {/* 剩余时间大字 */}
          <div className="mt-1 text-t2 font-bold tabular-nums text-ink">{mmss(remaining)}</div>

          {/* 细进度条 */}
          <div className="mt-2 h-1 w-full overflow-hidden rounded-chip bg-[var(--color-surface-2)]">
            <div
              className="h-full rounded-chip bg-[var(--color-accent)] transition-all duration-soft ease-soft"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="text-t5 font-semibold text-ink-soft">
              {focus?.ends_at
                ? t('focus.endsAt', {
                    time: clockLabel(new Date(Math.max(0, Date.parse(focus.ends_at) || 0))),
                  })
                : ''}
            </div>
            <button
              type="button"
              className="chip-btn px-3 py-1.5 text-t5 font-semibold text-danger"
              onClick={() => void stop()}
            >
              {t('focus.stop')}
            </button>
          </div>
        </div>
      ) : (
        <div>
          {/* 时长三枚胶囊 */}
          <div className="flex flex-wrap items-center gap-1.5">
            {PRESETS.map((option) => (
              <button
                key={String(option)}
                type="button"
                className={`px-3 py-1.5 text-t5 font-semibold ${
                  preset === option ? 'chip-btn chip-btn-active' : 'chip-btn text-ink-soft'
                }`}
                onClick={() => setPreset(option)}
              >
                {option === 'custom' ? t('focus.custom') : t('focus.minutes', { n: option })}
              </button>
            ))}
          </div>

          {/* 自定义时长步进（5~120 分钟） */}
          {preset === 'custom' ? (
            <div className="mt-2 flex items-center gap-2">
              <span className="text-t5 font-semibold text-ink-soft">{t('focus.customLabel')}</span>
              <button
                type="button"
                aria-label="-"
                className="icon-btn h-6 w-6 text-ink-soft"
                onClick={() => setCustomMinutes((prev) => Math.max(CUSTOM_MIN, prev - CUSTOM_STEP))}
              >
                −
              </button>
              <span className="w-[4.5rem] text-center text-t4 font-semibold tabular-nums text-ink">
                {t('focus.minutes', { n: customMinutes })}
              </span>
              <button
                type="button"
                aria-label="+"
                className="icon-btn h-6 w-6 text-ink-soft"
                onClick={() => setCustomMinutes((prev) => Math.min(CUSTOM_MAX, prev + CUSTOM_STEP))}
              >
                +
              </button>
            </div>
          ) : null}

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              className="chip-btn chip-btn-active px-4 py-1.5 text-t5 font-semibold"
              onClick={() => void start(preset === 'custom' ? customMinutes : preset)}
            >
              {t('focus.start')}
            </button>
          </div>
        </div>
      )}

      {/* 本地轻提示（2 秒淡出） */}
      {toast ? (
        <div
          className={`pointer-events-none fixed bottom-8 left-1/2 z-[70] -translate-x-1/2 rounded-chip border border-line glass-surface px-4 py-2 text-t4 text-ink shadow-[var(--shadow-soft)] ${
            toast.leaving ? 'anim-toast-out' : 'anim-toast-in'
          }`}
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  )
}
