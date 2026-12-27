'use client'

/**
 * Phase 8：下一闹钟 Bento 快捷卡（无外部依赖）。
 * 左侧「下一闹钟」标签 + 倒计时（i18n 插值），右侧「新建 / 管理」双入口（onNewAlarm 直达新建表单）。
 * 数据取 getAlarms() 中启用中最近一条（按 alarm_time + repeat_rule 推下次触发）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'

import { bridge } from '@/lib/bridge'
import { useI18n } from '@/lib/i18n'

/* 桥接契约本地声明（字段与后端一致，避免编译期依赖 bridge.ts 并行改动） */
type RepeatRule = 'once' | 'daily' | 'weekdays' | 'custom'

interface Alarm {
  id: number
  title: string
  alarm_time: string
  repeat_rule: RepeatRule
  repeat_days: string
  is_enabled: boolean
}

/** 推算下次触发时间（once 取最近一次该时刻：今天已过则顺延明天） */
function nextTrigger(alarm: Alarm, now: Date): Date | null {
  const [h, m] = alarm.alarm_time.split(':')
  const hour = Number(h)
  const minute = Number(m)
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null

  const base = new Date(now)
  base.setHours(hour, minute, 0, 0)

  let allowed: number[]
  if (alarm.repeat_rule === 'daily') allowed = [1, 2, 3, 4, 5, 6, 7]
  else if (alarm.repeat_rule === 'weekdays') allowed = [1, 2, 3, 4, 5]
  else if (alarm.repeat_rule === 'custom') {
    allowed = alarm.repeat_days
      .split(',')
      .map((part) => Number(part.trim()))
      .filter((d) => d >= 1 && d <= 7)
    if (allowed.length === 0) return null
  } else {
    allowed = [1, 2, 3, 4, 5, 6, 7] // once：最近一次该时刻
  }

  for (let offset = 0; offset <= 7; offset += 1) {
    const candidate = new Date(base)
    candidate.setDate(candidate.getDate() + offset)
    const iso = candidate.getDay() === 0 ? 7 : candidate.getDay()
    if (allowed.includes(iso) && candidate.getTime() > now.getTime()) return candidate
  }
  return null
}

export default function AlarmQuickCard(props: { onOpenAlarms: () => void; onNewAlarm: () => void }) {
  const { t } = useI18n()
  const [alarms, setAlarms] = useState<Alarm[]>([])
  const [now, setNow] = useState(() => Date.now())

  const load = useCallback(async () => {
    try {
      setAlarms(await bridge.getAlarms())
    } catch {
      // 拉取失败按空态展示，不打扰用户
    }
  }, [])

  // 挂载拉取 + 每分钟刷新倒计时
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => {
      setNow(Date.now())
      void load()
    }, 60000)
    return () => window.clearInterval(timer)
  }, [load])

  const upcoming = useMemo(() => {
    const base = new Date(now)
    let best: { at: Date; title: string } | null = null
    for (const alarm of alarms) {
      if (!alarm.is_enabled) continue
      const at = nextTrigger(alarm, base)
      if (!at) continue
      if (!best || at.getTime() < best.at.getTime()) best = { at, title: alarm.title }
    }
    return best
  }, [alarms, now])

  /** 倒计时文案：in 2h 15m / 2 小时 15 分后 …（i18n 插值） */
  const countdownLabel = (target: Date): string => {
    const totalMinutes = Math.max(0, Math.ceil((target.getTime() - now) / 60000))
    const days = Math.floor(totalMinutes / 1440)
    const hours = Math.floor((totalMinutes % 1440) / 60)
    const minutes = totalMinutes % 60
    if (days > 0) return t('alarm.inDHM', { d: days, h: hours, m: minutes })
    if (hours > 0 && minutes > 0) return t('alarm.inHM', { h: hours, m: minutes })
    if (hours > 0) return t('alarm.inH', { h: hours })
    if (minutes > 0) return t('alarm.inM', { m: minutes })
    return t('alarm.inSoon')
  }

  return (
    <div className="bento-card flex items-center justify-between gap-3 rounded-bento border border-line p-4">
      <div className="min-w-0">
        <div className="text-t5 font-semibold tracking-[0.22em] text-ink-soft">{t('alarm.next')}</div>
        <div className="mt-1 truncate text-t3 font-semibold tabular-nums text-ink">
          {upcoming ? countdownLabel(upcoming.at) : t('alarm.none')}
        </div>
        {upcoming ? (
          <div className="mt-0.5 truncate text-t5 font-semibold text-ink-soft">{upcoming.title}</div>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          className="chip-btn chip-btn-active px-3 py-1.5 text-t5 font-semibold"
          onClick={props.onNewAlarm}
        >
          {t('alarm.newAlarm')}
        </button>
        <button
          type="button"
          className="chip-btn px-3 py-1.5 text-t5 font-semibold text-ink-soft"
          onClick={props.onOpenAlarms}
        >
          {t('alarm.manage')}
        </button>
      </div>
    </div>
  )
}
