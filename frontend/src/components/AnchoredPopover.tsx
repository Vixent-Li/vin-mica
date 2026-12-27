'use client'

/**
 * 锚定弹层（Portal + fixed）：
 * 视口边界自动翻转（靠右改右对齐、靠下改上翻），彻底解决被父级滚动容器裁切的缺陷。
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'

import Portal from './Portal'

interface AnchoredPopoverProps {
  open: boolean
  anchorRef: RefObject<HTMLElement | null>
  onClose: () => void
  children: ReactNode
  /** 对齐方式：start = 与锚点左缘对齐，end = 与锚点右缘对齐 */
  align?: 'start' | 'end'
  gap?: number
}

export default function AnchoredPopover({
  open,
  anchorRef,
  onClose,
  children,
  align = 'start',
  gap = 8,
}: AnchoredPopoverProps) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  useLayoutEffect(() => {
    if (!open) return
    const update = () => {
      const anchor = anchorRef.current?.getBoundingClientRect()
      if (!anchor) return
      const panel = panelRef.current?.getBoundingClientRect()
      const width = panel?.width ?? 240
      const height = panel?.height ?? 200

      // 水平：优先对齐锚点，越界时翻转/夹取
      let left = align === 'end' ? anchor.right - width : anchor.left
      left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - width - 8))

      // 垂直：默认向下展开，底部放不下则翻转到锚点上方
      let top = anchor.bottom + gap
      if (top + height > window.innerHeight - 8) {
        top = Math.max(8, anchor.top - height - gap)
      }

      setPos({ top, left })
    }

    update()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true) // 捕获阶段跟随任意滚动容器
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, align, gap, anchorRef])

  useEffect(() => {
    if (!open) return
    const onAway = (event: MouseEvent) => {
      const target = event.target as Node
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return
      onClose()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onAway)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onAway)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, onClose, anchorRef])

  if (!open) return null

  return (
    <Portal>
      <div
        ref={panelRef}
        className="anim-fade-in fixed z-50"
        style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      >
        {children}
      </div>
    </Portal>
  )
}
