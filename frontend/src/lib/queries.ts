/**
 * TanStack Query 数据面：桥接数据的缓存、乐观更新与精确失效。
 * 生产包仅核心运行时（零 Devtools、零联网）。
 */
import { QueryClient, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'

import {
  bridge,
  type AppState,
  type CreateProjectPayload,
  type RecentMemo,
  type TrashData,
} from './bridge'
import type { CategoryDef } from './constants'
import type { DateMarks, Project, Step } from './types'
import type { ThemesConfig } from './themes'

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false },
    },
  })
}

export const queryKeys = {
  projects: (date: string) => ['projects', date] as const,
  marks: (span: string) => ['marks', span] as const,
  recent: ['recent'] as const,
  trash: ['trash'] as const,
  appState: ['app-state'] as const,
  themes: ['themes'] as const,
  search: (q: string) => ['search', q] as const,
}

/* ---------- 查询 ---------- */
export function useProjects(date: string) {
  return useQuery({
    queryKey: queryKeys.projects(date),
    queryFn: () => bridge.getProjectsByDate(date),
  })
}

export function useDateMarks(start: string, end: string) {
  return useQuery({
    queryKey: queryKeys.marks(`${start}:${end}`),
    queryFn: () => bridge.getDateMarks(start, end),
  })
}

export function useRecentMemos() {
  return useQuery({
    queryKey: queryKeys.recent,
    queryFn: () => bridge.getRecentMemos(4),
  })
}

export function useTrash() {
  return useQuery({ queryKey: queryKeys.trash, queryFn: () => bridge.getTrash() })
}

export function useAppState() {
  return useQuery({ queryKey: queryKeys.appState, queryFn: () => bridge.getAppState() })
}

export function useThemes() {
  return useQuery({ queryKey: queryKeys.themes, queryFn: () => bridge.getThemes() })
}

export function useSearch(query: string) {
  const keyword = query.trim()
  return useQuery({
    queryKey: queryKeys.search(keyword),
    queryFn: () => bridge.searchProjects(keyword),
    enabled: keyword.length > 0,
  })
}

/* ---------- 变更：乐观更新 + 精确失效 ---------- */
export function useProjectActions(date: string) {
  const qc = useQueryClient()
  const key = queryKeys.projects(date)

  const patch = useCallback(
    (updater: (prev: Project[]) => Project[]) => {
      qc.setQueryData<Project[]>(key, (prev) => (prev ? updater(prev) : prev))
    },
    [qc, key],
  )

  const settle = useCallback(
    (withRecent = false) => {
      void qc.invalidateQueries({ queryKey: key })
      void qc.invalidateQueries({ queryKey: ['marks'] })
      if (withRecent) void qc.invalidateQueries({ queryKey: queryKeys.recent })
    },
    [qc, key],
  )

  return {
    async create(payload: CreateProjectPayload) {
      const project = await bridge.createProject(payload)
      patch((prev) => [...prev, project])
      void qc.invalidateQueries({ queryKey: ['marks'] })
      return project
    },

    async toggleDone(project: Project) {
      const next = !project.is_completed
      patch((prev) => prev.map((p) => (p.id === project.id ? { ...p, is_completed: next } : p)))
      try {
        await bridge.updateProject(project.id, { is_completed: next })
        void qc.invalidateQueries({ queryKey: ['marks'] })
      } catch (err) {
        settle()
        throw err
      }
    },

    async rename(project: Project, title: string) {
      patch((prev) => prev.map((p) => (p.id === project.id ? { ...p, title } : p)))
      await bridge.updateProject(project.id, { title })
    },

    async saveMemo(project: Project, value: string) {
      patch((prev) =>
        prev.map((p) => (p.id === project.id ? { ...p, memo_markdown: value } : p)),
      )
      await bridge.updateProject(project.id, { memo_markdown: value })
      void qc.invalidateQueries({ queryKey: queryKeys.recent })
    },

    async softDelete(project: Project) {
      patch((prev) => prev.filter((p) => p.id !== project.id))
      try {
        await bridge.softDeleteProject(project.id)
        void qc.invalidateQueries({ queryKey: ['marks'] })
      } catch (err) {
        settle()
        throw err
      }
    },

    async restore(project: Project) {
      await bridge.restoreProject(project.id)
      settle(true)
    },

    async undoRollover(project: Project) {
      const result = await bridge.undoRollover(project.id)
      settle()
      return result
    },

    /* 子步骤（乐观更新嵌套 steps） */
    async addStep(project: Project, content: string) {
      const step = await bridge.addStep(project.id, content)
      patch((prev) =>
        prev.map((p) =>
          p.id === project.id ? { ...p, steps: [...p.steps, step] } : p,
        ),
      )
      return step
    },

    async toggleStep(project: Project, step: Step) {
      const next = !step.is_done
      patch((prev) =>
        prev.map((p) =>
          p.id === project.id
            ? {
                ...p,
                steps: p.steps.map((s) => (s.id === step.id ? { ...s, is_done: next } : s)),
              }
            : p,
        ),
      )
      try {
        await bridge.toggleStep(step.id, next)
      } catch (err) {
        settle()
        throw err
      }
    },

    async updateStep(project: Project, step: Step, content: string) {
      patch((prev) =>
        prev.map((p) =>
          p.id === project.id
            ? {
                ...p,
                steps: p.steps.map((s) => (s.id === step.id ? { ...s, content } : s)),
              }
            : p,
        ),
      )
      await bridge.updateStep(step.id, content)
    },

    async softDeleteStep(project: Project, step: Step) {
      patch((prev) =>
        prev.map((p) =>
          p.id === project.id
            ? { ...p, steps: p.steps.filter((s) => s.id !== step.id) }
            : p,
        ),
      )
      try {
        await bridge.softDeleteStep(step.id)
      } catch (err) {
        settle()
        throw err
      }
    },

    async restoreStep(project: Project, step: Step) {
      await bridge.restoreStep(step.id)
      settle()
    },
  }
}

/** 回收站恢复（托盘小窗）：恢复后精确失效相关缓存。 */
export function useTrashActions() {
  const qc = useQueryClient()
  const invalidate = useCallback(() => {
    void qc.invalidateQueries({ queryKey: queryKeys.trash })
    void qc.invalidateQueries({ queryKey: ['projects'] })
    void qc.invalidateQueries({ queryKey: ['marks'] })
    void qc.invalidateQueries({ queryKey: queryKeys.recent })
  }, [qc])

  return {
    async restoreProject(id: number) {
      await bridge.restoreProject(id)
      invalidate()
    },
    async restoreStep(id: number) {
      await bridge.restoreStep(id)
      invalidate()
    },
    async exportBackup() {
      return bridge.exportBackup()
    },
  }
}

export type { AppState, CategoryDef, DateMarks, Project, RecentMemo, Step, ThemesConfig, TrashData }
