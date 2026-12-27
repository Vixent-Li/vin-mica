'use client'

/**
 * 无边框窗口三按钮：最小化到任务栏 / 最大化·还原 / 关闭。
 * 关闭行为遵循 app_settings.close_behavior（'' = 每次弹自定义 Glass 确认框）。
 */
import { useEffect, useState } from 'react'

import { bridge } from '@/lib/bridge'
import { useI18n } from '@/lib/i18n'
import CloseConfirmModal, { type CloseDecision } from './CloseConfirmModal'
import { IconClose, IconMaximize, IconMinimize, IconRestore } from './icons'

export default function WindowControls() {
  const { t } = useI18n()
  const [maximized, setMaximized] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [closeBehavior, setCloseBehavior] = useState('')

  useEffect(() => {
    void bridge
      .getAppState()
      .then((state) => setCloseBehavior(state.close_behavior || ''))
      .catch(() => undefined)
  }, [])

  const handleMinimize = () => {
    void bridge.minimizeWindow().catch(() => undefined)
  }

  const handleMaximize = () => {
    void bridge
      .toggleMaximizeWindow()
      .then((res) => setMaximized(res.maximized))
      .catch(() => undefined)
  }

  const handleClose = () => {
    if (closeBehavior === 'tray' || closeBehavior === 'quit') {
      void bridge.closeWindow(closeBehavior).catch(() => undefined)
    } else {
      setConfirmOpen(true)
    }
  }

  const handleConfirm = (decision: CloseDecision) => {
    setConfirmOpen(false)
    if (decision.remember) setCloseBehavior(decision.action)
    void bridge.closeWindow(decision.action, decision.remember).catch(() => undefined)
  }

  return (
    <div className="no-drag flex items-center gap-1">
      <button type="button" className="icon-btn" title={t('close.minimize')} onClick={handleMinimize}>
        <IconMinimize />
      </button>
      <button
        type="button"
        className="icon-btn"
        title={maximized ? t('close.restore') : t('close.maximize')}
        onClick={handleMaximize}
      >
        {maximized ? <IconRestore /> : <IconMaximize />}
      </button>
      <button
        type="button"
        className="icon-btn hover:text-danger"
        title={t('common.close')}
        onClick={handleClose}
      >
        <IconClose />
      </button>

      <CloseConfirmModal
        open={confirmOpen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirm}
      />
    </div>
  )
}
