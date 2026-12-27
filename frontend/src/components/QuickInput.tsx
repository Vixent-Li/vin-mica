'use client'

/**
 * 快速录入条：通透云母台 + 底部几何基线（聚焦流光点亮）。
 * 分类色点 + 配色小弹框（Portal 顶层定位 + 视口边界翻转，修复裁切缺陷）。
 */
import { useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { ACCENT_OPTIONS, CATEGORIES, catVarFor, type CategoryDef } from '@/lib/constants'
import { useI18n } from '@/lib/i18n'
import AnchoredPopover from './AnchoredPopover'

interface QuickInputProps {
  onCreate: (title: string, category: CategoryDef, accent: string) => void | Promise<void>
}

export default function QuickInput({ onCreate }: QuickInputProps) {
  const { t } = useI18n()
  const [value, setValue] = useState('')
  const [category, setCategory] = useState<CategoryDef>(CATEGORIES[0])
  const [accent, setAccent] = useState('') // '' = 跟随分类
  const [paletteOpen, setPaletteOpen] = useState(false)
  const paletteRef = useRef<HTMLDivElement>(null)

  const effective = accent || catVarFor(category.label)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const title = value.trim()
    if (!title) return
    setValue('')
    void onCreate(title, category, accent)
  }

  return (
    <form
      onSubmit={submit}
      className="quick-input-stage flex flex-wrap items-center gap-x-3 gap-y-2 py-3"
    >
      {/* 分类色点 */}
      <div className="flex items-center gap-2">
        {CATEGORIES.map((item) => {
          const active = item.label === category.label
          return (
            <button
              key={item.label}
              type="button"
              title={item.label}
              aria-label={t('quick.categoryAria', { name: item.label })}
              onClick={() => setCategory(item)}
              className="h-3.5 w-3.5 rounded-chip transition-all duration-soft ease-bounce hover:scale-110"
              style={{
                backgroundColor: catVarFor(item.label),
                boxShadow: active
                  ? `0 0 0 2px var(--color-surface), 0 0 0 3.5px ${catVarFor(item.label)}`
                  : 'none',
                opacity: active ? 1 : 0.55,
              }}
            />
          )
        })}
      </div>

      {/* 配色小弹框（focus） */}
      <div ref={paletteRef}>
        <button
          type="button"
          title={t('quick.colorTitle')}
          aria-label={t('quick.colorAria')}
          onClick={() => setPaletteOpen((open) => !open)}
          className={`h-4 w-4 rounded-chip border transition-all duration-soft ease-bounce hover:scale-110 ${
            accent ? 'border-transparent' : 'border-dashed border-[var(--color-ink-soft)]'
          }`}
          style={{ backgroundColor: effective }}
        />
      </div>

      <AnchoredPopover
        open={paletteOpen}
        anchorRef={paletteRef}
        onClose={() => setPaletteOpen(false)}
      >
        <div className="glass-surface glass-edge-liquid rounded-bento border border-line p-2.5 shadow-[var(--shadow-soft)]">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-t5 font-semibold tracking-[0.16em] text-ink-soft">{t('quick.colorLabel')}</span>
            <button
              type="button"
              onClick={() => {
                setAccent('')
                setPaletteOpen(false)
              }}
              className={`chip-btn px-2 py-[3px] text-t5 font-semibold ${
                accent === '' ? 'chip-btn-active' : 'text-ink-soft'
              }`}
            >
              {t('quick.followCategory')}
            </button>
          </div>

          <div className="grid w-[11.25rem] grid-cols-5 gap-2">
            {ACCENT_OPTIONS.map((option) => {
              const active = accent === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  title={option.name}
                  aria-label={t('quick.accentAria', { name: option.name })}
                  onClick={() => {
                    setAccent(option.value)
                    setPaletteOpen(false)
                  }}
                  className="h-5 w-5 rounded-chip transition-all duration-soft ease-bounce hover:scale-110"
                  style={{
                    backgroundColor: option.value,
                    boxShadow: active
                      ? '0 0 0 2px var(--color-surface), 0 0 0 3.5px var(--color-accent)'
                      : 'none',
                  }}
                />
              )
            })}
          </div>
        </div>
      </AnchoredPopover>

      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder={t('quick.placeholder')}
        className="min-w-[10rem] flex-1 bg-transparent text-t4 font-medium text-ink outline-hidden placeholder:text-ink-soft"
      />

      <span className="text-t5 font-semibold tracking-[0.22em] text-ink-soft">ENTER</span>
    </form>
  )
}
