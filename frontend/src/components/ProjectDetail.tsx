'use client'

/**
 * 项目详情抽屉（Glass 滑出）：标题编辑 / 子步骤清单 / 灵感备注。
 * 小卡片点击唤出，平滑滑入；编辑逻辑与原卡片一致。
 */
import { useEffect, useState } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'

import { catVarFor } from '@/lib/constants'
import { daysBetween, formatFullCN } from '@/lib/dates'
import { useI18n } from '@/lib/i18n'
import type { Project, Step } from '@/lib/types'
import MemoEditor from './MemoEditor'
import StepsList from './StepsList'
import { IconClose } from './icons'

interface ProjectDetailProps {
  project: Project | null
  onClose: () => void
  onRename: (title: string) => void
  onToggleDone: () => void
  onRemove: () => void
  onUndoRollover: () => void
  onAddStep: (content: string) => void
  onToggleStep: (step: Step) => void
  onUpdateStep: (step: Step, content: string) => void
  onRemoveStep: (step: Step) => void
  onMemoSave: (value: string) => void
}

export default function ProjectDetail(props: ProjectDetailProps) {
  const { t, locale } = useI18n()
  const project = props.project
  const [title, setTitle] = useState('')

  useEffect(() => {
    setTitle(project?.title ?? '')
  }, [project?.id, project?.title])

  if (!project) return null

  const accentValue = project.accent_color || catVarFor(project.category_tag)
  const accentStyle = {
    '--color-accent': accentValue,
    '--color-accent-soft': `color-mix(in srgb, ${accentValue} 16%, transparent)`,
  } as CSSProperties
  const rolledDays = project.rollover_origin_date
    ? daysBetween(project.rollover_origin_date, project.target_date)
    : 0

  const commitTitle = () => {
    const next = title.trim()
    if (!next || next === project.title) {
      setTitle(project.title)
      return
    }
    props.onRename(next)
  }

  const handleTitleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      commitTitle()
    } else if (event.key === 'Escape') {
      setTitle(project.title)
    }
  }

  return (
    <div className="fixed inset-0 z-40">
      <div
        className="absolute inset-0 bg-scrim transition-opacity duration-soft"
        onClick={props.onClose}
      />

      <aside
        className="anim-slide-right glass-surface absolute right-0 top-0 flex h-full w-[26rem] max-w-[92vw] flex-col border-l border-line shadow-[var(--shadow-hover)]"
        style={accentStyle}
      >
        {/* 头部 */}
        <div className="flex items-start gap-2.5 border-b border-line px-5 pb-3 pt-4">
          <input
            type="checkbox"
            className="check-bento mt-1"
            checked={project.is_completed}
            onChange={props.onToggleDone}
            aria-label={t('common.toggleDone', { title: project.title })}
          />

          <div className="min-w-0 flex-1">
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              onBlur={commitTitle}
              onKeyDown={handleTitleKey}
              className="w-full rounded-xs bg-transparent text-t2 font-bold text-ink outline-hidden focus-ring"
            />
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="chip-btn px-2.5 py-[3px] text-t5 font-semibold text-ink-soft">
                {formatFullCN(project.target_date, locale)}
              </span>
              <span
                className="h-2 w-2 rounded-chip"
                style={{ backgroundColor: accentValue }}
                title={project.category_tag}
              />
              {project.rollover_origin_date ? (
                <span className="flex items-center gap-1 rounded-chip border border-line px-2 py-[3px] text-t5 font-semibold text-ink-soft">
                  {t('detail.rolledFrom', { count: rolledDays })}
                  <button type="button" className="text-accent" onClick={props.onUndoRollover}>
                    {t('common.undo')}
                  </button>
                </span>
              ) : null}
            </div>
          </div>

          <button type="button" className="icon-btn shrink-0" title={t('detail.closeTitle')} onClick={props.onClose}>
            <IconClose />
          </button>
        </div>

        {/* 主体：子步骤 + 灵感备注 */}
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-4">
          <StepsList
            steps={project.steps}
            onAdd={props.onAddStep}
            onToggle={props.onToggleStep}
            onUpdate={props.onUpdateStep}
            onRemove={props.onRemoveStep}
          />
          <MemoEditor value={project.memo_markdown} onSave={props.onMemoSave} />
        </div>

        {/* 底部：删除 */}
        <div className="border-t border-line px-5 py-3">
          <button
            type="button"
            className="chip-btn w-full py-2 text-t5 font-semibold text-danger"
            onClick={props.onRemove}
          >
            {t('detail.softDelete')}
          </button>
        </div>
      </aside>
    </div>
  )
}
