'use client'

/**
 * 时间禅意仪表舱（Phase 8 精简版）：
 * 呼吸灯微光状态点 + 大字日期看板 + 有机流动渐变进度条。
 * 统计微卡与最近灵感已外移至右侧横向 Bento 概览行，左栏聚焦「时间与提醒中枢」。
 */
import { daysBetween, formatMonthDay, relativeLabel, todayISO, weekdayLabel } from '@/lib/dates'
import { useI18n } from '@/lib/i18n'

/** 相对日期文案键（昨天 / 今天 / 明天 / 后天），其余回落 dates.relativeLabel */
const RELATIVE_KEYS: Record<number, string> = {
  [-1]: 'nav.yesterday',
  0: 'nav.today',
  1: 'nav.tomorrow',
  2: 'nav.dayAfter',
}

interface TimeCockpitProps {
  date: string
  doneCount: number
  total: number
}

export default function TimeCockpit({ date, doneCount, total }: TimeCockpitProps) {
  const { t, locale } = useI18n()
  const progress = total === 0 ? 0 : Math.round((doneCount / total) * 100)
  const relativeKey = RELATIVE_KEYS[daysBetween(todayISO(), date)]
  const dayLabel = relativeKey ? t(relativeKey) : relativeLabel(date, locale)

  return (
    <div className="bento-card relative flex flex-col gap-4 p-5">
      <div className="flex items-center gap-2.5">
        <span className="breathe-dot h-2 w-2 rounded-chip bg-accent" />
        <span className="text-t5 font-semibold tracking-[0.22em] text-ink-soft">
          {dayLabel} · FOCUS
        </span>
      </div>

      <div>
        <div className="text-t1 font-bold tracking-tight text-ink">
          {formatMonthDay(date, locale)}
        </div>
        <div className="mt-1 text-t3 font-semibold text-ink-soft">{weekdayLabel(date, locale)}</div>
      </div>

      <div>
        <div className="flex items-baseline justify-between">
          <span className="text-t5 font-semibold tracking-[0.12em] text-ink-soft">
            {t('card.progress')}
          </span>
          <span className="text-t3 font-mono font-semibold tabular-nums text-ink">
            {doneCount}
            <span className="text-t5 text-ink-soft">/{total}</span>
          </span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-chip bg-[var(--color-surface-2)]">
          <div
            className="liquid-shimmer h-full rounded-chip"
            style={{
              width: `${progress}%`,
              minWidth: progress > 0 ? '2.75rem' : '0',
              background:
                'linear-gradient(90deg, var(--color-accent), var(--cat-idea) 55%, var(--cat-work))',
              transition: 'width var(--duration-slow) var(--ease-jelly)',
            }}
          />
        </div>
      </div>
    </div>
  )
}
