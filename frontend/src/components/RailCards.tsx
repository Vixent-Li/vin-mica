'use client'

/**
 * 左栏「最近灵感」速览（本周条已并入统一 CalendarPanel）。
 */
import { type RecentMemo } from '@/lib/bridge'
import { catVarFor } from '@/lib/constants'
import { formatMonthDay } from '@/lib/dates'
import { useI18n } from '@/lib/i18n'

/** 统计微卡（进行中 / 灵感数）：横向 Bento 概览行复用 */
export function StatCard(props: { label: string; value: number; dot: string }) {
  return (
    <div className="bento-card flex flex-col gap-1.5 px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 shrink-0 rounded-chip" style={{ backgroundColor: props.dot }} />
        <span className="text-t5 font-semibold tracking-[0.12em] text-ink-soft">{props.label}</span>
      </div>
      <div className="text-t2 font-mono font-bold leading-none tabular-nums text-ink">{props.value}</div>
    </div>
  )
}

export function RecentInspiration(props: {
  items: RecentMemo[]
  onOpen: (projectId: number, date: string) => void
}) {
  const { t, locale } = useI18n()
  return (
    <div className="bento-card flex flex-col gap-1 px-4 py-3">
      <div className="text-t5 font-semibold tracking-[0.16em] text-ink-soft">{t('memo.recent')}</div>

      {props.items.length === 0 ? (
        <div className="py-3 text-t5 font-semibold text-ink-soft">
          {t('memo.recentEmpty')}
        </div>
      ) : (
        props.items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => props.onOpen(item.id, item.target_date)}
            className="flex flex-col gap-0.5 rounded-xs px-1 py-1.5 text-left transition-colors duration-soft hover:bg-[var(--color-surface-2)]"
          >
            <div className="flex items-center gap-2">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-chip"
                style={{ backgroundColor: catVarFor(item.category_tag) }}
              />
              <span className="min-w-0 flex-1 truncate text-t4 font-medium text-ink">
                {item.title}
              </span>
              <span className="shrink-0 text-t5 font-semibold text-ink-soft">
                {formatMonthDay(item.target_date, locale)}
              </span>
            </div>
            <div className="truncate pl-3.5 text-t5 font-semibold text-ink-soft">{item.snippet}</div>
          </button>
        ))
      )}
    </div>
  )
}
