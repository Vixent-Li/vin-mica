/** 前后端共享的数据契约（与 desktop/api.py 的序列化结果一一对应）。 */

export interface Step {
  id: number
  project_id: number
  content: string
  is_done: boolean
  sort_order: number
  created_at: string
}

export interface Project {
  id: number
  target_date: string
  title: string
  category_tag: string
  accent_color: string
  memo_markdown: string
  is_completed: boolean
  sort_order: number
  created_at: string
  updated_at: string
  /** 首次顺延前的原始日期；有值 = 处于顺延态 */
  rollover_origin_date: string | null
  rollover_count: number
  steps: Step[]
}

export type ThemeMode = 'light' | 'dark'

export type AppSettings = Record<string, string>

/** 日历待办标记（分类色块用） */
export interface CalendarDayInfo {
  count: number
  categories: string[]
}

export type DateMarks = Record<string, CalendarDayInfo>
