'use client'

/**
 * Phase 8：闹钟响铃 / 专注结束全屏 Glass 浮层（自注册常驻，无 props）。
 * - 监听后端广播 window.__vinmicaAlarmFired / window.__vinmicaFocusEnded；
 * - 响铃播放 /sounds/{sound_file}（播完不循环，可点「再响一次」重播）；
 * - Esc 等同「关闭」：闹钟 → bridge.dismissAlarm，专注结束 → 仅收起浮层。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

import Portal from '@/components/Portal'
import { bridge } from '@/lib/bridge'
import { useI18n } from '@/lib/i18n'

/* 广播载荷本地声明（字段与后端契约一致，避免编译期依赖 bridge.ts 并行改动） */
interface FiredAlarm {
  id: number
  title: string
  sound_file: string
  fired_at: string
}

interface FocusEndedInfo {
  sound_file: string
  title?: string
}

type RingMode = 'alarm' | 'focus'

interface RingState {
  mode: RingMode
  id: number | null
  title: string
  soundFile: string
  time: string
}

/** 以交叉类型访问广播入口，避免 declare global 与 bridge.ts 重复声明冲突 */
type BroadcastWindow = Window & {
  __vinmicaAlarmFired?: (alarm: FiredAlarm) => void
  __vinmicaFocusEnded?: (info: FocusEndedInfo) => void
}

/** 24 小时制 HH:MM */
function clockLabel(date: Date): string {
  return `${`${date.getHours()}`.padStart(2, '0')}:${`${date.getMinutes()}`.padStart(2, '0')}`
}

export default function AlarmRing() {
  const { t } = useI18n()
  const [ring, setRing] = useState<RingState | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  // 供异步回调读取当前浮层状态（Esc / 按钮共用关闭路径）
  const ringRef = useRef<RingState | null>(null)

  useEffect(() => {
    ringRef.current = ring
  }, [ring])

  /** 收起浮层并停声（不发桥接调用） */
  const close = useCallback(() => {
    audioRef.current?.pause()
    setRing(null)
  }, [])

  /** 「关闭」：闹钟走 dismissAlarm，专注结束浮层仅收起 */
  const handleDismiss = useCallback(async () => {
    const current = ringRef.current
    close()
    if (current?.mode === 'alarm' && current.id != null) {
      await bridge.dismissAlarm(current.id).catch(() => undefined)
    }
  }, [close])

  /** 「稍后提醒 5 分钟」 */
  const handleSnooze = useCallback(async () => {
    const current = ringRef.current
    close()
    if (current?.mode === 'alarm' && current.id != null) {
      await bridge.snoozeAlarm(current.id).catch(() => undefined)
    }
  }, [close])

  /** 专注结束后「开始下一轮」：默认 25 分钟 */
  const handleNextRound = useCallback(async () => {
    close()
    await bridge.startFocus(25).catch(() => undefined)
  }, [close])

  // 注册后端广播入口（常驻组件，卸载时清理）
  useEffect(() => {
    const win = window as BroadcastWindow
    const onAlarmFired = (alarm: FiredAlarm) => {
      setRing({
        mode: 'alarm',
        id: alarm.id,
        title: alarm.title,
        soundFile: alarm.sound_file,
        time: clockLabel(new Date()),
      })
    }
    const onFocusEnded = (info: FocusEndedInfo) => {
      setRing({
        mode: 'focus',
        id: null,
        title: info.title ?? '',
        soundFile: info.sound_file,
        time: clockLabel(new Date()),
      })
    }
    win.__vinmicaAlarmFired = onAlarmFired
    win.__vinmicaFocusEnded = onFocusEnded
    return () => {
      delete win.__vinmicaAlarmFired
      delete win.__vinmicaFocusEnded
    }
  }, [])

  // 浮层出现即播放提示音（单次，不循环；自动播放受限时静默降级）
  useEffect(() => {
    const audio = audioRef.current
    if (!ring || !audio) return
    audio.currentTime = 0
    void audio.play().catch(() => undefined)
  }, [ring])

  // Esc 等同「关闭」
  useEffect(() => {
    if (!ring) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        void handleDismiss()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ring, handleDismiss])

  if (!ring) return null

  const isAlarm = ring.mode === 'alarm'

  return (
    <Portal>
      <div role="dialog" aria-modal="true" className="fixed inset-0 z-[80] flex items-center justify-center">
        {/* 全屏 Glass 遮罩（blur ≤ 12px 红线内） */}
        <div className="glass-mask absolute inset-0" onClick={() => void handleDismiss()} />

        <div className="anim-fade-in glass-surface glass-edge-liquid relative flex w-[24rem] max-w-[90vw] flex-col rounded-bento border border-line p-6 shadow-[var(--shadow-hover)]">
          <div className="text-t5 font-semibold tracking-[0.22em] text-ink-soft">
            {isAlarm ? t('alarm.ringing') : t('focus.title')}
          </div>

          <div className="mt-2 text-t2 font-bold text-ink">
            {isAlarm ? (ring.title || t('alarm.ringing')) : t('alarm.focusEnded')}
          </div>

          {isAlarm ? (
            <div className="mt-1 text-t3 font-semibold tabular-nums text-ink-soft">{ring.time}</div>
          ) : (
            <p className="mt-1 text-t4 text-ink-soft">{t('alarm.focusEndedHint')}</p>
          )}

          {/* 提示音：单次播放，可手动重播 */}
          <audio ref={audioRef} src={`/sounds/${ring.soundFile}`} preload="auto" className="hidden" />

          <div className="mt-5 flex items-center gap-2">
            {isAlarm ? (
              <>
                <button
                  type="button"
                  className="chip-btn px-3 py-1.5 text-t5 font-semibold text-ink-soft"
                  onClick={() => void audioRef.current?.play().catch(() => undefined)}
                >
                  {t('alarm.replay')}
                </button>
                <button
                  type="button"
                  className="chip-btn chip-btn-active ml-auto px-3 py-1.5 text-t5 font-semibold"
                  onClick={() => void handleSnooze()}
                >
                  {t('alarm.snooze5')}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="chip-btn chip-btn-active ml-auto px-3 py-1.5 text-t5 font-semibold"
                onClick={() => void handleNextRound()}
              >
                {t('alarm.nextRound')}
              </button>
            )}
            <button
              type="button"
              className="chip-btn px-3 py-1.5 text-t5 font-semibold text-ink-soft"
              onClick={() => void handleDismiss()}
            >
              {t('alarm.dismiss')}
            </button>
          </div>
        </div>
      </div>
    </Portal>
  )
}
