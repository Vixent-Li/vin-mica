'use client'

/**
 * 自动更新对话框（自研 Glass 模态，禁原生 alert/confirm）：
 * 发现新版 → 更新日志 → 下载并更新（进度）→ SHA256 校验 → 退出完成更新（通道 A）。
 * 进度来自 backend/updater.py 状态机（get_update_state 轮询 500ms），
 * 校验通过后落盘 PowerShell 更新脚本并退出主程序（脚本负责备份/覆盖/重启/回滚）。
 */
import { useEffect, useRef, useState } from 'react'

import { bridge, type UpdateInfo, type UpdateState } from '@/lib/bridge'
import { useI18n } from '@/lib/i18n'
import Portal from './Portal'

interface UpdateDialogProps {
  info: UpdateInfo
  onClose: () => void
}

/** 异常信息前缀剥离（envelope 兜底形如 "UpdateError: xxx"） */
function cleanError(message: string): string {
  return message.replace(/^[A-Za-z_]+Error:\s*/, '')
}

function formatMB(bytes: number): string {
  return `${(Math.max(0, bytes) / 1024 / 1024).toFixed(1)}MB`
}

export default function UpdateDialog({ info, onClose }: UpdateDialogProps) {
  const { t } = useI18n()
  const [state, setState] = useState<UpdateState | null>(null)
  const [restarting, setRestarting] = useState(false)
  const timerRef = useRef<number | null>(null)

  const phase = state?.phase ?? 'idle'
  const busy = restarting || phase === 'downloading' || phase === 'verifying' || phase === 'applying'
  const percent =
    state && state.total > 0 ? Math.min(100, Math.round((state.received / state.total) * 100)) : 0

  const stopPolling = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => () => stopPolling(), [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  /** 下载 → 校验（状态机驱动）→ 就绪后自动进入应用阶段 */
  const handleInstall = async () => {
    try {
      await bridge.startUpdateDownload()
    } catch (err) {
      setState({
        phase: 'error',
        received: 0,
        total: 0,
        message: t('update.failed', { message: cleanError(err instanceof Error ? err.message : String(err)) }),
        latest: info.latest,
      })
      return
    }
    setState({ phase: 'downloading', received: 0, total: 0, message: '', latest: info.latest })
    stopPolling()
    timerRef.current = window.setInterval(() => {
      void (async () => {
        try {
          const next = await bridge.getUpdateState()
          setState(next)
          if (next.phase === 'ready') {
            stopPolling()
            // 不立即消失：先亮"即将重启完成更新"视图（约 4.5s），避免"已经结束"错觉
            setRestarting(true)
            window.setTimeout(() => {
              void handleApply()
            }, 4500)
          } else if (next.phase === 'error') {
            stopPolling()
          }
        } catch (err) {
          stopPolling()
          setState({
            phase: 'error',
            received: 0,
            total: 0,
            message: t('update.failed', { message: cleanError(err instanceof Error ? err.message : String(err)) }),
            latest: info.latest,
          })
        }
      })()
    }, 500)
  }

  /** 应用更新：脚本落盘并拉起 → 退出主程序（脚本等 PID 消亡后完成替换） */
  const handleApply = async () => {
    try {
      await bridge.applyUpdate()
      setState({ phase: 'applying', received: 0, total: 0, message: '', latest: info.latest })
      void bridge.quitApp().catch(() => undefined)
    } catch (err) {
      setState({
        phase: 'error',
        received: 0,
        total: 0,
        message: t('update.failed', { message: cleanError(err instanceof Error ? err.message : String(err)) }),
        latest: info.latest,
      })
    }
  }

  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center">
        <div className="absolute inset-0 bg-scrim backdrop-blur-[10px]" onClick={() => !busy && onClose()} />

        <div className="anim-fade-in glass-surface glass-edge-liquid relative w-[30rem] rounded-bento border border-line p-5 shadow-[var(--shadow-hover)]">
          <div className="text-t3 font-semibold text-ink">{t('update.foundTitle', { version: info.latest })}</div>
          <p className="mt-1 text-t5 font-semibold text-ink-soft">{t('update.notes')}</p>

          <div className="mt-2 max-h-64 overflow-y-auto rounded-[var(--radius-sm)] border border-line bg-surface-2 p-3">
            <p className="whitespace-pre-wrap text-t5 leading-[1.6] text-ink">
              {info.notes.trim() || t('update.notesEmpty')}
            </p>
          </div>

          {(busy || phase === 'error') && (
            <div className="mt-3">
              {restarting && (
                <>
                  <div className="update-marquee" />
                  <p className="mt-2 text-t5 font-semibold text-ink">{t('update.installing')}</p>
                  <p className="mt-1 text-t5 leading-[1.6] text-ink-soft">{t('update.installNotice')}</p>
                </>
              )}
              {!restarting && busy && (
                <>
                  <div className="h-2 overflow-hidden rounded-chip bg-surface-2">
                    <div
                      className="h-full rounded-chip bg-accent transition-all duration-soft ease-soft"
                      style={{ width: phase === 'downloading' ? `${percent}%` : '100%' }}
                    />
                  </div>
                  <p className="mt-1.5 text-t5 font-semibold text-ink-soft">
                    {phase === 'downloading' &&
                      t('update.downloading', {
                        received: formatMB(state?.received ?? 0),
                        total: formatMB(state?.total ?? 0),
                      })}
                    {phase === 'verifying' && t('update.verifying')}
                    {phase === 'applying' && t('update.applying')}
                  </p>
                </>
              )}
              {phase === 'error' && (
                <p className="text-t5 leading-[1.6] text-error">{state?.message || t('update.failed', { message: '' })}</p>
              )}
            </div>
          )}

          <div className="mt-4 flex justify-end gap-2">
            {phase === 'error' ? (
              <button type="button" className="chip-btn px-3 py-1.5 text-t5 font-semibold text-ink-soft" onClick={onClose}>
                {t('common.close')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="chip-btn px-3 py-1.5 text-t5 font-semibold text-ink-soft"
                  onClick={onClose}
                  disabled={busy}
                >
                  {t('update.later')}
                </button>
                <button
                  type="button"
                  className="chip-btn chip-btn-active px-3 py-1.5 text-t5 font-semibold"
                  onClick={() => void handleInstall()}
                  disabled={busy}
                >
                  {t('update.install')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Portal>
  )
}
