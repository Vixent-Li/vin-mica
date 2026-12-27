'use client'

/**
 * 模块化 Bento 小卡片（告别长条沟槽感）：
 * 分类色点 / 标题 / 进度胶囊 / MEMO 标记 / 顺延角标；点击唤出详情抽屉编辑。
 */
import type { CSSProperties, MouseEvent } from 'react'

import { catVarFor } from '@/lib/constants'
import { daysBetween } from '@/lib/dates'
import { useI18n } from '@/lib/i18n'
import type { Project } from '@/lib/types'
import { IconTrash } from './icons'

interface ProjectCardProps {
  project: Project
  fresh?: boolean
  onOpen: () => void
  onToggleDone: () => void
  onRemove: () => void
  onUndoRollover: () => void
}

export default function ProjectCard(props: ProjectCardProps) {
  const { t } = useI18n()
  const { project, fresh } = props
  const doneCount = project.steps.filter((s) => s.is_done).length
  const accentValue = project.accent_color || catVarFor(project.category_tag)
  const accentStyle = {
    '--color-accent': accentValue,
    '--color-accent-soft': `color-mix(in srgb, ${accentValue} 16%, transparent)`,
  } as CSSProperties
  const rolledDays = project.rollover_origin_date
    ? daysBetween(project.rollover_origin_date, project.target_date)
    : 0

  const stop = (event: MouseEvent) => event.stopPropagation()

  return (
    <article
      className={`bento-card group relative flex cursor-pointer flex-col gap-2.5 p-4 ${
        fresh ? 'anim-slide-in' : ''
      }`}
      style={accentStyle}
      onClick={props.onOpen}
    >
      <div className="flex items-start gap-2.5">
        <input
          type="checkbox"
          className="check-bento mt-0.5"
          checked={project.is_completed}
          onClick={stop}
          onChange={props.onToggleDone}
          aria-label={t('common.toggleDone', { title: project.title })}
        />

        <span
          className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-chip"
          style={{ backgroundColor: accentValue }}
          title={project.category_tag}
        />

        <h3
          className={`line-clamp-2 min-w-0 flex-1 text-t3 font-semibold leading-snug ${
            project.is_completed ? 'text-ink-soft line-through' : 'text-ink'
          }`}
        >
          {project.title}
        </h3>

        <button
          type="button"
          title={t('card.softDelete')}
          className="icon-btn h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100"
          onClick={(event) => {
            stop(event)
            props.onRemove()
          }}
        >
          <IconTrash size={14} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {project.steps.length > 0 ? (
          <span className="chip-btn px-2.5 py-[3px] text-t5 font-semibold text-ink-soft">
            {doneCount}/{project.steps.length}
          </span>
        ) : null}

        {project.memo_markdown.trim() ? (
          <span className="chip-btn px-2.5 py-[3px] text-t5 font-semibold text-ink-soft">MEMO</span>
        ) : null}

        {project.rollover_origin_date ? (
          <span className="flex items-center gap-1 rounded-chip border border-line px-2 py-[3px] text-t5 font-semibold text-ink-soft">
            {t('card.rolled', { count: rolledDays })}
            <button
              type="button"
              className="text-accent"
              onClick={(event) => {
                stop(event)
                props.onUndoRollover()
              }}
            >
              {t('common.undo')}
            </button>
          </span>
        ) : null}

        <span className="ml-auto text-t5 font-semibold text-ink-soft opacity-0 transition-opacity duration-soft group-hover:opacity-100">
          {t('common.detail')}
        </span>
      </div>
    </article>
  )
}
