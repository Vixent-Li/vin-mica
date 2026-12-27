'use client'

/**
 * 子步骤 / 流程清单：
 * 勾选切换、点击原地编辑、回车连续新增、悬停软删除。
 */
import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

import { useI18n } from '@/lib/i18n'
import type { Step } from '@/lib/types'
import { IconPlus, IconTrash } from './icons'

interface StepsListProps {
  steps: Step[]
  onAdd: (content: string) => void | Promise<void>
  onToggle: (step: Step) => void | Promise<void>
  onUpdate: (step: Step, content: string) => void | Promise<void>
  onRemove: (step: Step) => void | Promise<void>
}

export default function StepsList({ steps, onAdd, onToggle, onUpdate, onRemove }: StepsListProps) {
  const { t } = useI18n()
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingValue, setEditingValue] = useState('')
  const draftRef = useRef<HTMLInputElement>(null)

  const commitDraft = async () => {
    const content = draft.trim()
    if (!content) return
    setDraft('')
    await onAdd(content)
    draftRef.current?.focus() // 回车后保持焦点，支持连续新增
  }

  const commitEdit = async (step: Step) => {
    const content = editingValue.trim()
    setEditingId(null)
    if (content && content !== step.content) await onUpdate(step, content)
  }

  const handleDraftKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void commitDraft()
    }
  }

  const handleEditKey = (event: KeyboardEvent<HTMLInputElement>, step: Step) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void commitEdit(step)
    } else if (event.key === 'Escape') {
      setEditingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="mb-1 text-t5 font-semibold tracking-[0.22em] text-ink-soft">STEPS</div>

      {steps.map((step) => (
        <div key={step.id} className="step-row group flex items-center gap-3 py-2">
          <input
            type="checkbox"
            className="check-bento"
            checked={step.is_done}
            onChange={() => void onToggle(step)}
            aria-label={t('steps.toggleDone', { content: step.content })}
          />

          {editingId === step.id ? (
            <input
              autoFocus
              value={editingValue}
              onChange={(event) => setEditingValue(event.target.value)}
              onBlur={() => void commitEdit(step)}
              onKeyDown={(event) => handleEditKey(event, step)}
              className="flex-1 border border-line bg-transparent px-1.5 py-0.5 text-t4 font-medium text-ink outline-hidden focus-ring"
            />
          ) : (
            <button
              type="button"
              onClick={() => {
                setEditingId(step.id)
                setEditingValue(step.content)
              }}
              className={`flex-1 truncate text-left text-t4 font-medium transition-all duration-soft ease-soft ${
                step.is_done ? 'text-ink-soft line-through' : 'text-ink'
              }`}
            >
              {step.content}
            </button>
          )}

          <button
            type="button"
            title={t('steps.softDelete')}
            onClick={() => void onRemove(step)}
            className="icon-btn h-6 w-6 opacity-0 group-hover:opacity-100"
          >
            <IconTrash size={13} />
          </button>
        </div>
      ))}

      <div className="flex items-center gap-3 py-2">
        <span className="flex h-[17px] w-[17px] items-center justify-center text-ink-soft">
          <IconPlus size={13} />
        </span>
        <input
          ref={draftRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleDraftKey}
          placeholder={t('steps.addPlaceholder')}
          className="flex-1 bg-transparent text-t4 font-medium text-ink outline-hidden placeholder:text-ink-soft"
        />
      </div>
    </div>
  )
}
