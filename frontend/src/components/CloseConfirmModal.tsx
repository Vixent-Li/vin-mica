'use client'

/**
 * 关闭询问 Glass 模态框（自研，禁原生 alert/confirm）：
 * 「最小化到系统托盘（推荐）」/「直接退出应用」+ 记住我的选择（可于设置中修改）。
 */
import { useEffect, useState } from 'react'

import { useI18n } from '@/lib/i18n'
import Portal from './Portal'

export interface CloseDecision {
  action: 'tray' | 'quit'
  remember: boolean
}

interface CloseConfirmModalProps {
  open: boolean
  onCancel: () => void
  onConfirm: (decision: CloseDecision) => void
}

export default function CloseConfirmModal({ open, onCancel, onConfirm }: CloseConfirmModalProps) {
  const { t } = useI18n()
  const [action, setAction] = useState<'tray' | 'quit'>('tray')
  const [remember, setRemember] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onCancel])

  if (!open) return null

  return (
    <Portal>
      <div className="fixed inset-0 z-[60] flex items-center justify-center">
      {/* Glass 遮罩（局部小半径 blur，红线允许范围） */}
      <div className="absolute inset-0 bg-scrim backdrop-blur-[10px]" onClick={onCancel} />

      <div className="anim-fade-in glass-surface glass-edge-liquid relative w-[26rem] rounded-bento border border-line p-5 shadow-[var(--shadow-hover)]">
        <div className="text-t3 font-semibold text-ink">{t('close.title')}</div>
        <p className="mt-1 text-t4 text-ink-soft">{t('close.subtitle')}</p>

        <div className="mt-3 flex flex-col gap-2">
          {(
            [
              { value: 'tray', labelKey: 'close.trayOption', hintKey: 'close.trayHint' },
              { value: 'quit', labelKey: 'close.quitOption', hintKey: 'close.quitHint' },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setAction(option.value)}
              className={`flex items-start gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2 text-left transition-all duration-soft ease-jelly ${
                action === option.value
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                  : 'border-line hover:bg-[var(--color-surface-2)]'
              }`}
            >
              <span
                className={`mt-1 h-3 w-3 shrink-0 rounded-chip border ${
                  action === option.value
                    ? 'border-transparent bg-accent'
                    : 'border-[var(--color-ink-soft)]'
                }`}
              />
              <span>
                <span className="block text-t4 font-medium text-ink">{t(option.labelKey)}</span>
                <span className="block text-t5 font-semibold text-ink-soft">{t(option.hintKey)}</span>
              </span>
            </button>
          ))}
        </div>

        <label className="mt-3 flex cursor-pointer items-center gap-2 text-t5 font-semibold text-ink-soft">
          <input
            type="checkbox"
            className="check-bento"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          {t('close.remember')}
        </label>

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="chip-btn px-3 py-1.5 text-t5 font-semibold text-ink-soft" onClick={onCancel}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="chip-btn chip-btn-active px-3 py-1.5 text-t5 font-semibold"
            onClick={() => onConfirm({ action, remember })}
          >
            {t('common.confirm')}
          </button>
        </div>
        </div>
      </div>
    </Portal>
  )
}
