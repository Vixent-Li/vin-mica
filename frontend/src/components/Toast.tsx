'use client'

/**
 * 轻量 Toast 反馈系统（禁用原生 alert/confirm，元指令 4.2）。
 * 底部居中胶囊提示，3 秒内可点击撤销动作，随后平滑渐隐。
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import { useI18n } from '@/lib/i18n'

export interface ToastAction {
  label: string
  run: () => void | Promise<void>
}

interface ToastItem {
  id: number
  message: string
  action?: ToastAction
  leaving?: boolean
}

interface ToastApi {
  show: (message: string, action?: ToastAction) => void
}

const ToastContext = createContext<ToastApi | null>(null)
const VISIBLE_MS = 3000
const LEAVE_MS = 320

export function useToast(): ToastApi {
  const { t } = useI18n()
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error(t('toast.providerMissing'))
  return ctx
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const seq = useRef(0)

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)))
    setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), LEAVE_MS)
  }, [])

  const show = useCallback(
    (message: string, action?: ToastAction) => {
      const id = ++seq.current
      setItems((prev) => [...prev.slice(-2), { id, message, action }])
      setTimeout(() => dismiss(id), VISIBLE_MS)
    },
    [dismiss],
  )

  const runAction = useCallback(
    async (item: ToastItem) => {
      dismiss(item.id)
      try {
        await item.action?.run()
      } catch {
        /* 失败提示由调用方负责 */
      }
    },
    [dismiss],
  )

  // 稳定引用：避免上层 useCallback 依赖抖动引发的重复请求
  const value = useMemo<ToastApi>(() => ({ show }), [show])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-8 z-50 flex flex-col items-center gap-2">
        {items.map((item) => (
          <div
            key={item.id}
            className={`pointer-events-auto flex items-center gap-3 rounded-chip border border-line glass-surface px-4 py-2 text-t4 font-normal text-ink shadow-[var(--shadow-soft)] ${
              item.leaving ? 'anim-toast-out' : 'anim-toast-in'
            }`}
          >
            <span>{item.message}</span>
            {item.action ? (
              <button
                type="button"
                className="chip-btn px-2.5 py-[3px] text-t5 font-semibold text-accent"
                onClick={() => void runAction(item)}
              >
                {item.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
