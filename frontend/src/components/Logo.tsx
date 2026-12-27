'use client'

/**
 * VIN-Mica 品牌 Logo（wordmark B 基线杠 + 图形标 1 渐变字标砖）
 * 选型定稿 2026-12-28（/brand 候选页用户裁定），规范 docs/brand-guidelines.md。
 * 字形轮廓：思源宋体 Noto Serif SC 500/700 矢量化（brand-paths.ts，build-logos.py 生成），
 * 按自然字宽排布（禁 textLength 等宽拉伸）。fill=currentColor 明暗自适应，基线杠走品牌渐变。
 */
import type { CSSProperties } from 'react'

import { BRAND_PATHS } from '@/lib/brand-paths'

const BRAND = BRAND_PATHS.mica

export type LogoSize = 'sm' | 'md' | 'lg'

const SCALE: Record<LogoSize, { mark: number; wordHeight: number; badgeClass: string; padClass: string; gapPx: number }> = {
  sm: { mark: 22, wordHeight: 17, badgeClass: 'text-t5 font-semibold', padClass: 'px-2 py-[2px]', gapPx: 10 },
  md: { mark: 30, wordHeight: 23, badgeClass: 'text-t5 font-semibold', padClass: 'px-2.5 py-[3px]', gapPx: 14 },
  lg: { mark: 44, wordHeight: 34, badgeClass: 'text-t5 font-semibold', padClass: 'px-3 py-[4px]', gapPx: 18 },
}

/** 图形标：渐变字标砖（squircle + 反白首字母） */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox={BRAND.icon.viewBox} aria-hidden>
      <defs>
        <linearGradient id="vin-mica-ic" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={BRAND.gradFrom} />
          <stop offset="1" stopColor={BRAND.gradTo} />
        </linearGradient>
      </defs>
      <path d={BRAND.icon.tile} fill="url(#vin-mica-ic)" />
      <g fill="#ffffff" fillOpacity="0.96" dangerouslySetInnerHTML={{ __html: BRAND.icon.letter }} />
    </svg>
  )
}

/** wordmark：VIN- 常规 + MICA 粗体（矢量轮廓）+ 品牌渐变基线杠 */
export function BrandWordmark({ height = 23, className = '' }: { height?: number; className?: string }) {
  const vb = BRAND.wordmark.viewBox.split(' ').map(Number)
  const width = (vb[2] / vb[3]) * height
  return (
    <svg
      width={width}
      height={height}
      viewBox={BRAND.wordmark.viewBox}
      role="img"
      aria-label="VIN-MICA"
      className={`select-none ${className}`}
    >
      <defs>
        <linearGradient id="vin-mica-wm" x1="0" y1="0" x2="1" y2="0">
          <stop stopColor={BRAND.gradFrom} />
          <stop offset="1" stopColor={BRAND.gradTo} />
        </linearGradient>
      </defs>
      <g fill="currentColor" dangerouslySetInnerHTML={{ __html: BRAND.wordmark.glyphs }} />
      <rect
        x={BRAND.wordmark.bar.x}
        y={BRAND.wordmark.bar.y}
        width={BRAND.wordmark.bar.w}
        height={BRAND.wordmark.bar.h}
        fill="url(#vin-mica-wm)"
      />
    </svg>
  )
}

export interface LogoProps {
  size?: LogoSize
  /** 右侧徽章的文案；传 null 只显示标 */
  badge?: string | null
  /** 仅图形标（家族侧栏收起态，§8.2 七条 6） */
  markOnly?: boolean
  className?: string
  style?: CSSProperties
}

export default function Logo({ size = 'md', badge = '标签 · 计划', markOnly = false, className = '', style }: LogoProps) {  // i18n-exempt 品牌标签
  const s = SCALE[size]

  return (
    <span
      aria-label="VIN-Mica"
      className={`inline-flex select-none items-center ${className}`}
      style={{ gap: s.gapPx, color: 'var(--color-ink)', ...style }}
    >
      <BrandMark size={s.mark} />
      {!markOnly && <BrandWordmark height={s.wordHeight} className="text-ink" />}

      {!markOnly && badge ? (
        <span
          className={`rounded-chip border border-line ${s.padClass} ${s.badgeClass} uppercase leading-none tracking-[0.22em] text-ink-soft`}
        >
          {badge}
        </span>
      ) : null}
    </span>
  )
}
