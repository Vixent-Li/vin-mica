'use client'

/**
 * 全局微交互层（零 blur、纯合成层）：
 * 1. 卡片悬停随动微光 —— 把鼠标坐标写入 .bento-card 的 --mx/--my，
 *    CSS radial-gradient 跟随光斑（rAF 节流，零重排）；
 * 2. 按钮点按水波涟漪 —— 事件委托，仅追加一次性 span 动画节点。
 */
import { useEffect } from 'react'

const RIPPLE_SELECTOR = 'button, .ripple'

export default function MicroInteractions() {
  useEffect(() => {
    let frame = 0
    let pendingCard: Element | null = null
    let pendingEvent: MouseEvent | null = null

    const flushGlow = () => {
      frame = 0
      const card = pendingCard as HTMLElement | null
      const event = pendingEvent
      if (!card || !event) return
      const rect = card.getBoundingClientRect()
      card.style.setProperty('--mx', `${event.clientX - rect.left}px`)
      card.style.setProperty('--my', `${event.clientY - rect.top}px`)
    }

    const onMouseMove = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      const card = target?.closest('.bento-card')
      if (!card) return
      pendingCard = card
      pendingEvent = event
      if (!frame) frame = window.requestAnimationFrame(flushGlow)
    }

    const onClick = (event: MouseEvent) => {
      const target = (event.target as HTMLElement | null)?.closest(RIPPLE_SELECTOR) as
        | HTMLElement
        | null
      if (!target) return
      const rect = target.getBoundingClientRect()
      const size = Math.max(rect.width, rect.height)
      const dot = document.createElement('span')
      dot.className = 'ripple-dot'
      dot.style.width = `${size}px`
      dot.style.height = `${size}px`
      dot.style.left = `${event.clientX - rect.left - size / 2}px`
      dot.style.top = `${event.clientY - rect.top - size / 2}px`
      target.appendChild(dot)
      dot.addEventListener('animationend', () => dot.remove(), { once: true })
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('click', onClick)
    return () => {
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('click', onClick)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  return null
}
