'use client'

/**
 * Phase 8：闹钟管理面板（自包含，供设置中心嵌入，无 props）。
 * - 闹钟列表：时间大字 + 标题 + 重复规则 / 音效胶囊 + 自绘启停滑块 + 软删除；
 * - 内联新建 / 编辑表单：标题 + HH:MM 双下拉（禁原生日期时间输入框）+ 重复四选 + 自定义星期 + 音效下拉；
 * - 音效区：上传自定义 MP3/WAV、试听 / 停止（同一 audio 元素 play/pause）、内置 / 自定义标记；
 * - 轻提示为自绘 2 秒淡出胶囊（禁 alert / confirm）。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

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
  sound_id: string
  is_enabled: boolean
  project_id: number | null
  created_at: string
  last_fired_at?: string | null
}

interface SoundInfo {
  id: string
  name: string
  kind: 'builtin' | 'custom'
  file: string
}

interface FormState {
  title: string
  hour: string
  minute: string
  repeatRule: RepeatRule
  days: number[] // ISO 周一=1 … 周日=7
  soundId: string
}

const HOURS: readonly string[] = Array.from({ length: 24 }, (_, i) => `${i}`.padStart(2, '0'))
const MINUTES: readonly string[] = Array.from({ length: 60 }, (_, i) => `${i}`.padStart(2, '0'))
const REPEAT_RULES: readonly RepeatRule[] = ['once', 'daily', 'weekdays', 'custom']
const ISO_WEEK: readonly number[] = [1, 2, 3, 4, 5, 6, 7]

/** "HH:MM" → 零填充双段 */
function parseHHMM(value: string): { hour: string; minute: string } {
  const [h = '00', m = '00'] = value.split(':')
  return { hour: h.trim().padStart(2, '0'), minute: m.trim().padStart(2, '0') }
}

/** 自绘胶囊滑块开关行 */
function ToggleRow(props: {
  label: string
  checked: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      className={`relative h-[18px] w-[34px] shrink-0 rounded-chip border transition-all duration-soft ease-jelly ${
        props.checked
          ? 'border-transparent bg-[var(--color-accent)]'
          : 'border-line bg-[var(--color-surface-2)]'
      }`}
      onClick={() => props.onChange(!props.checked)}
    >
      <span
        className={`absolute top-[2px] h-[12px] w-[12px] rounded-chip bg-[var(--color-surface)] transition-all duration-soft ease-jelly ${
          props.checked ? 'left-[18px]' : 'left-[2px]'
        }`}
      />
    </button>
  )
}

/** 小图标（本地内联 SVG，禁新增依赖） */
function IconPencil() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M10.2 2.8l3 3L5.6 13.4l-3.4.4.4-3.4zM9 4l3 3" />
    </svg>
  )
}

function IconTrash() {
  return (
    <svg
      viewBox="0 0 16 16"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 4.5h11M6 4.5V3h4v1.5M4 4.5l.7 8.2a1 1 0 0 0 1 .8h4.6a1 1 0 0 0 1-.8L12 4.5M6.5 7v3.5M9.5 7v3.5" />
    </svg>
  )
}

export default function AlarmPanel(props: { autoCreate?: boolean }) {
  const { t } = useI18n()

  const [alarms, setAlarms] = useState<Alarm[]>([])
  const [sounds, setSounds] = useState<SoundInfo[]>([])

  // 新建 / 编辑表单（内联展开）
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [form, setForm] = useState<FormState>({
    title: '',
    hour: '07',
    minute: '30',
    repeatRule: 'once',
    days: [],
    soundId: '',
  })

  // 试听：同一 audio 元素 play / pause
  const [preview, setPreview] = useState<SoundInfo | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  // 本地轻提示（2 秒淡出小胶囊，替代原生 alert）
  const [toast, setToast] = useState<{ text: string; leaving: boolean } | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const showToast = useCallback((text: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current)
    if (leaveTimer.current) clearTimeout(leaveTimer.current)
    setToast({ text, leaving: false })
    toastTimer.current = setTimeout(() => {
      setToast((cur) => (cur ? { ...cur, leaving: true } : cur))
      leaveTimer.current = setTimeout(() => setToast(null), 220)
    }, 2000)
  }, [])

  const showFailure = useCallback(
    (err: unknown) => {
      showToast(t('toast.actionFailed', { message: err instanceof Error ? err.message : String(err) }))
    },
    [showToast, t],
  )

  const loadAlarms = useCallback(async () => {
    setAlarms(await bridge.getAlarms())
  }, [])

  const loadSounds = useCallback(async () => {
    setSounds(await bridge.getSounds())
  }, [])

  // 挂载拉取闹钟与音效
  useEffect(() => {
    void loadAlarms().catch((err: unknown) => showFailure(err))
    void loadSounds().catch((err: unknown) => showFailure(err))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 试听播放 / 停止
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (preview) {
      audio.currentTime = 0
      void audio.play().catch(() => undefined)
    } else {
      audio.pause()
    }
  }, [preview])

  // 卸载清理：停声 + 清计时器
  useEffect(() => {
    return () => {
      audioRef.current?.pause()
      if (toastTimer.current) clearTimeout(toastTimer.current)
      if (leaveTimer.current) clearTimeout(leaveTimer.current)
    }
  }, [])

  const openCreate = useCallback(() => {
    setEditingId(null)
    setForm({
      title: '',
      hour: '07',
      minute: '30',
      repeatRule: 'once',
      days: [],
      soundId: sounds[0]?.id ?? '',
    })
    setFormOpen(true)
  }, [sounds])

  const openEdit = useCallback((alarm: Alarm) => {
    const { hour, minute } = parseHHMM(alarm.alarm_time)
    const days = alarm.repeat_days
      .split(',')
      .map((part) => Number(part.trim()))
      .filter((d) => d >= 1 && d <= 7)
    setEditingId(alarm.id)
    setForm({
      title: alarm.title,
      hour,
      minute,
      repeatRule: alarm.repeat_rule,
      days,
      soundId: alarm.sound_id,
    })
    setFormOpen(true)
  }, [])

  const closeForm = useCallback(() => {
    setFormOpen(false)
    setEditingId(null)
  }, [])

  // 快捷入口联动：autoCreate 打开时自动展开新建表单（仅一次，待音效就绪后执行）
  const autoCreateDone = useRef(false)
  useEffect(() => {
    if (!props.autoCreate || autoCreateDone.current || sounds.length === 0) return
    autoCreateDone.current = true
    openCreate()
  }, [props.autoCreate, sounds, openCreate])

  const toggleDay = useCallback((day: number) => {
    setForm((prev) => ({
      ...prev,
      days: prev.days.includes(day) ? prev.days.filter((d) => d !== day) : [...prev.days, day],
    }))
  }, [])

  /** 保存（新建 / 更新） */
  const save = useCallback(async () => {
    const payload = {
      title: form.title.trim() || `${form.hour}:${form.minute}`,
      alarm_time: `${form.hour}:${form.minute}`,
      repeat_rule: form.repeatRule,
      repeat_days: [...form.days].sort((a, b) => a - b).join(','),
      sound_id: form.soundId || sounds[0]?.id || '',
    }
    try {
      if (editingId != null) {
        await bridge.updateAlarm(editingId, payload)
      } else {
        await bridge.createAlarm(payload)
      }
      await loadAlarms()
      closeForm()
      showToast(editingId != null ? t('alarm.updated') : t('alarm.created'))
    } catch (err) {
      showFailure(err)
    }
  }, [form, editingId, sounds, loadAlarms, closeForm, showToast, showFailure, t])

  /** 软删除（点击即删，禁原生 confirm） */
  const remove = useCallback(
    async (alarm: Alarm) => {
      try {
        await bridge.deleteAlarm(alarm.id)
        await loadAlarms()
        showToast(t('alarm.deleted'))
      } catch (err) {
        showFailure(err)
      }
    },
    [loadAlarms, showToast, showFailure, t],
  )

  /** 启停 */
  const toggleEnabled = useCallback(
    async (alarm: Alarm, next: boolean) => {
      try {
        await bridge.toggleAlarm(alarm.id, next)
        await loadAlarms()
      } catch (err) {
        showFailure(err)
      }
    },
    [loadAlarms, showFailure],
  )

  /** 上传自定义音效（原生文件框由后端拉起；用户取消时静默返回） */
  const upload = useCallback(async () => {
    try {
      const sound = await bridge.uploadSound()
      if (!sound) return
      await loadSounds()
      showToast(t('sounds.uploaded'))
    } catch (err) {
      showFailure(err)
    }
  }, [loadSounds, showToast, showFailure, t])

  const togglePreview = useCallback((sound: SoundInfo) => {
    setPreview((cur) => (cur?.id === sound.id ? null : sound))
  }, [])

  const soundName = (id: string): string => sounds.find((s) => s.id === id)?.name ?? id

  const repeatLabel = (rule: RepeatRule): string => {
    if (rule === 'daily') return t('alarm.repeatDaily')
    if (rule === 'weekdays') return t('alarm.repeatWeekdays')
    if (rule === 'custom') return t('alarm.repeatCustom')
    return t('alarm.repeatOnce')
  }

  return (
    <div className="flex flex-col gap-5">
      {/* ---------- 闹钟列表 ---------- */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-t3 font-semibold text-ink">{t('alarm.title')}</h3>
          <button
            type="button"
            className="chip-btn px-3 py-1.5 text-t5 font-semibold text-accent"
            onClick={openCreate}
          >
            {t('alarm.newAlarm')}
          </button>
        </div>

        {alarms.length === 0 ? (
          <p className="mt-3 text-t4 text-ink-soft">{t('alarm.empty')}</p>
        ) : (
          <ul className="mt-2">
            {alarms.map((alarm) => (
              <li key={alarm.id} className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
                <div className="w-[4.25rem] shrink-0 text-t3 font-semibold tabular-nums text-ink">
                  {(() => {
                    const { hour, minute } = parseHHMM(alarm.alarm_time)
                    return `${hour}:${minute}`
                  })()}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="truncate text-t4 font-medium text-ink">{alarm.title}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-chip border border-line px-2 py-[2px] text-t5 font-semibold text-ink-soft">
                      {repeatLabel(alarm.repeat_rule)}
                    </span>
                    <span className="rounded-chip border border-line px-2 py-[2px] text-t5 font-semibold text-ink-soft">
                      {soundName(alarm.sound_id)}
                    </span>
                  </div>
                </div>

                <ToggleRow
                  label={t('alarm.enableToggle', { title: alarm.title })}
                  checked={alarm.is_enabled}
                  onChange={(next) => void toggleEnabled(alarm, next)}
                />

                <button
                  type="button"
                  title={t('common.edit')}
                  className="icon-btn h-6 w-6 text-ink-soft"
                  onClick={() => openEdit(alarm)}
                >
                  <IconPencil />
                </button>
                <button
                  type="button"
                  title={t('alarm.deleteAlarm')}
                  className="icon-btn h-6 w-6 text-danger"
                  onClick={() => void remove(alarm)}
                >
                  <IconTrash />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------- 新建 / 编辑表单（内联展开） ---------- */}
      {formOpen ? (
        <section className="anim-fade-in glass-surface flex flex-col gap-3 rounded-bento border border-line p-4">
          <div className="text-t4 font-semibold text-ink">
            {editingId != null ? t('alarm.editAlarm') : t('alarm.newAlarm')}
          </div>

          {/* 标题 */}
          <label className="flex flex-col gap-1">
            <span className="text-t5 font-semibold text-ink-soft">{t('alarm.titleLabel')}</span>
            <input
              value={form.title}
              onChange={(event) => setForm((prev) => ({ ...prev, title: event.target.value }))}
              placeholder={t('alarm.titlePlaceholder')}
              className="rounded-chip border border-line bg-transparent px-2.5 py-1.5 text-t4 text-ink outline-hidden focus-ring"
            />
          </label>

          {/* 时间：HH:MM 双下拉自绘（禁原生 date/time 输入框） */}
          <div className="flex items-center gap-2">
            <span className="text-t5 font-semibold text-ink-soft">{t('alarm.timeLabel')}</span>
            <select
              aria-label={t('alarm.hourLabel')}
              value={form.hour}
              onChange={(event) => setForm((prev) => ({ ...prev, hour: event.target.value }))}
              className="rounded-chip border border-line bg-[var(--color-surface-2)] px-2 py-1.5 text-t4 text-ink outline-hidden focus-ring"
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {h}
                </option>
              ))}
            </select>
            <span className="text-t4 font-semibold text-ink-soft">:</span>
            <select
              aria-label={t('alarm.minuteLabel')}
              value={form.minute}
              onChange={(event) => setForm((prev) => ({ ...prev, minute: event.target.value }))}
              className="rounded-chip border border-line bg-[var(--color-surface-2)] px-2 py-1.5 text-t4 text-ink outline-hidden focus-ring"
            >
              {MINUTES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* 重复规则四选胶囊 */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-t5 font-semibold text-ink-soft">{t('alarm.repeatLabel')}</span>
            {REPEAT_RULES.map((rule) => (
              <button
                key={rule}
                type="button"
                className={`px-2.5 py-[3px] text-t5 font-semibold ${
                  form.repeatRule === rule ? 'chip-btn chip-btn-active' : 'chip-btn text-ink-soft'
                }`}
                onClick={() => setForm((prev) => ({ ...prev, repeatRule: rule }))}
              >
                {repeatLabel(rule)}
              </button>
            ))}
          </div>

          {/* 自定义星期多选（ISO 周一=1） */}
          {form.repeatRule === 'custom' ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-t5 font-semibold text-ink-soft">{t('alarm.pickDays')}</span>
              {ISO_WEEK.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-pressed={form.days.includes(day)}
                  className={`px-2.5 py-[3px] text-t5 font-semibold ${
                    form.days.includes(day) ? 'chip-btn chip-btn-active' : 'chip-btn text-ink-soft'
                  }`}
                  onClick={() => toggleDay(day)}
                >
                  {t(`calendar.weekday.${day % 7}`)}
                </button>
              ))}
            </div>
          ) : null}

          {/* 音效下拉 */}
          <label className="flex items-center gap-2">
            <span className="shrink-0 text-t5 font-semibold text-ink-soft">{t('alarm.soundLabel')}</span>
            <select
              value={form.soundId}
              onChange={(event) => setForm((prev) => ({ ...prev, soundId: event.target.value }))}
              className="min-w-0 flex-1 rounded-chip border border-line bg-[var(--color-surface-2)] px-2 py-1.5 text-t4 text-ink outline-hidden focus-ring"
            >
              {sounds.map((sound) => (
                <option key={sound.id} value={sound.id}>
                  {sound.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="chip-btn px-3 py-1.5 text-t5 font-semibold text-ink-soft"
              onClick={closeForm}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="chip-btn chip-btn-active px-3 py-1.5 text-t5 font-semibold"
              onClick={() => void save()}
            >
              {t('common.save')}
            </button>
          </div>
        </section>
      ) : null}

      {/* ---------- 音效区 ---------- */}
      <section>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-t3 font-semibold text-ink">{t('sounds.title')}</h3>
          <button
            type="button"
            className="chip-btn px-3 py-1.5 text-t5 font-semibold text-accent"
            onClick={() => void upload()}
          >
            {t('sounds.upload')}
          </button>
        </div>

        {sounds.length === 0 ? (
          <p className="mt-3 text-t4 text-ink-soft">{t('sounds.empty')}</p>
        ) : (
          <ul className="mt-2">
            {sounds.map((sound) => (
              <li key={sound.id} className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0">
                <span className="min-w-0 flex-1 truncate text-t4 font-medium text-ink">{sound.name}</span>
                <span className="shrink-0 rounded-chip border border-line px-2 py-[2px] text-t5 font-semibold text-ink-soft">
                  {sound.kind === 'builtin' ? t('sounds.builtin') : t('sounds.custom')}
                </span>
                <button
                  type="button"
                  className="chip-btn shrink-0 px-2.5 py-[3px] text-t5 font-semibold text-accent"
                  onClick={() => togglePreview(sound)}
                >
                  {preview?.id === sound.id ? t('sounds.stop') : t('sounds.preview')}
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* 试听用同一 audio 元素 play / pause */}
        <audio ref={audioRef} src={preview ? `/sounds/${preview.file}` : undefined} preload="none" className="hidden" />
      </section>

      {/* 本地轻提示（2 秒淡出） */}
      {toast ? (
        <div
          className={`pointer-events-none fixed bottom-8 left-1/2 z-[70] -translate-x-1/2 rounded-chip border border-line glass-surface px-4 py-2 text-t4 text-ink shadow-[var(--shadow-soft)] ${
            toast.leaving ? 'anim-toast-out' : 'anim-toast-in'
          }`}
        >
          {toast.text}
        </div>
      ) : null}
    </div>
  )
}
