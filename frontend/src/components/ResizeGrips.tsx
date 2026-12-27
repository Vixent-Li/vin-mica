'use client'

/**
 * 无边框窗口边缘 / 角拖拽缩放抓手（8 向，含右下角），
 * 实时缩放（节流 55ms）+ 松手防抖保存 width/height 至 app_settings。
 */
import { useCallback, useEffect, useRef } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

import { bridge, type WindowBounds } from '@/lib/bridge'

type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

const MIN_W = 640
const MIN_H = 560
const THROTTLE_MS = 55

const EDGE_CLASS: Record<Edge, string> = {
  n: 'left-3 right-3 top-0 h-[6px] cursor-n-resize',
  s: 'left-3 right-3 bottom-0 h-[8px] cursor-s-resize',
  w: 'top-3 bottom-3 left-0 w-[6px] cursor-w-resize',
  e: 'top-3 bottom-3 right-0 w-[6px] cursor-e-resize',
  nw: 'left-0 top-0 h-4 w-4 cursor-nw-resize',
  ne: 'right-0 top-0 h-4 w-4 cursor-ne-resize',
  sw: 'left-0 bottom-0 h-4 w-4 cursor-sw-resize',
  se: 'right-0 bottom-0 h-5 w-5 cursor-se-resize',
}

interface DragState extends WindowBounds {
  edge: Edge
  screenX: number
  screenY: number
}

export default function ResizeGrips() {
  const dragRef = useRef<DragState | null>(null)
  const pendingRef = useRef<WindowBounds | null>(null)
  const lastSentRef = useRef(0)

  const send = useCallback((rect: WindowBounds, force = false) => {
    const now = Date.now()
    if (!force && now - lastSentRef.current < THROTTLE_MS) return
    lastSentRef.current = now
    void bridge.resizeWindow(rect.x, rect.y, rect.width, rect.height).catch(() => undefined)
  }, [])

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const drag = dragRef.current
      if (!drag) return
      const dx = event.screenX - drag.screenX
      const dy = event.screenY - drag.screenY

      let { x, y, width, height } = drag
      if (drag.edge.includes('e')) width += dx
      if (drag.edge.includes('s')) height += dy
      if (drag.edge.includes('w')) width -= dx
      if (drag.edge.includes('n')) height -= dy

      // 左/上边缘缩放同步平移窗口；触及最小尺寸时锁住坐标
      if (drag.edge.includes('w')) {
        if (width < MIN_W) x = drag.x + (drag.width - MIN_W)
        else x = drag.x + dx
      }
      if (drag.edge.includes('n')) {
        if (height < MIN_H) y = drag.y + (drag.height - MIN_H)
        else y = drag.y + dy
      }

      const rect = {
        x: Math.round(x),
        y: Math.round(y),
        width: Math.round(Math.max(MIN_W, width)),
        height: Math.round(Math.max(MIN_H, height)),
      }
      pendingRef.current = rect
      send(rect)
    }

    const onUp = () => {
      dragRef.current = null
      if (pendingRef.current) send(pendingRef.current, true) // 收尾尺寸不被节流吞掉
      pendingRef.current = null
      void bridge.saveWindowBounds().catch(() => undefined)
    }

    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [send])

  const begin = (edge: Edge) => (event: ReactMouseEvent) => {
    event.preventDefault()
    void (async () => {
      try {
        const bounds = await bridge.getWindowBounds()
        dragRef.current = { ...bounds, edge, screenX: event.screenX, screenY: event.screenY }
      } catch {
        /* 无桥环境忽略 */
      }
    })()
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      {(Object.keys(EDGE_CLASS) as Edge[]).map((edge) => (
        <div
          key={edge}
          className={`pointer-events-auto absolute ${EDGE_CLASS[edge]}`}
          onMouseDown={begin(edge)}
        />
      ))}
    </div>
  )
}
