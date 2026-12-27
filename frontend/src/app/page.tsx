'use client'

/**
 * 桌面主工作台（Phase 7：TanStack Query 数据面）：
 * 左栏 = 统一日历面板 + 时间仪表舱 + 最近灵感；右栏 = 录入台 + 小卡网格 + Glass 详情抽屉。
 */
import { useCallback, useEffect, useState } from 'react'

import AlarmQuickCard from '@/components/AlarmQuickCard'
import AlarmRing from '@/components/AlarmRing'
import CalendarPanel from '@/components/CalendarPanel'
import FocusTimer from '@/components/FocusTimer'
import ProjectCard from '@/components/ProjectCard'
import ProjectDetail from '@/components/ProjectDetail'
import QuickInput from '@/components/QuickInput'
import { RecentInspiration, StatCard } from '@/components/RailCards'
import AboutDialog from '@/components/AboutDialog'
import AppSidebar from '@/components/AppSidebar'
import ResizeGrips from '@/components/ResizeGrips'
import SettingsCenter from '@/components/SettingsCenter'
import TimeCockpit from '@/components/TimeCockpit'
import UpdateDialog from '@/components/UpdateDialog'
import WindowControls from '@/components/WindowControls'
import { useToast } from '@/components/Toast'
import { useThemeProfile } from '@/hooks/useThemeProfile'
import { bridge, type UpdateInfo } from '@/lib/bridge'
import { catVarFor, type CategoryDef } from '@/lib/constants'
import { monthSpan, todayISO } from '@/lib/dates'
import { useI18n, type Lang } from '@/lib/i18n'
import { useDateMarks, useProjectActions, useProjects, useRecentMemos } from '@/lib/queries'
import type { Project, Step, ThemeMode } from '@/lib/types'

export default function HomePage() {
  const toast = useToast()
  const { t, lang, setLang } = useI18n()
  const { mode, setProfile, paletteId } = useThemeProfile()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsAlarmCreate, setSettingsAlarmCreate] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const [selected, setSelected] = useState<string>(todayISO())
  const [detailId, setDetailId] = useState<number | null>(null)
  const [freshId, setFreshId] = useState<number | null>(null)
  const [timezone, setTimezone] = useState('Asia/Shanghai')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [autoUpdate, setAutoUpdate] = useState(true)
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)

  /* 侧栏偏好装载：时区（ui.timezone）与收起态（ui.sidebarCollapsed），与主题同机制持久化 */
  useEffect(() => {
    let alive = true
    void bridge
      .getSettings()
      .then((settings) => {
        if (!alive) return
        setTimezone(
          settings['ui.timezone'] || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai',
        )
        setSidebarCollapsed(settings['ui.sidebarCollapsed'] === '1')
        setAutoUpdate(settings['ui.autoUpdate'] !== '0')
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])

  /* 自动检查更新（docs/update-design.md §4/§5）：启动延迟 30s，仅打包版提示新版，失败静默 */
  useEffect(() => {
    if (!autoUpdate) return
    const timer = setTimeout(() => {
      void bridge
        .checkUpdate()
        .then((info) => {
          if (info.frozen && info.has_update) setUpdateInfo(info)
        })
        .catch(() => undefined)
    }, 30000)
    return () => clearTimeout(timer)
  }, [autoUpdate])

  const span = monthSpan(selected)
  const projectsQuery = useProjects(selected)
  const marksQuery = useDateMarks(span.start, span.end)
  const recentQuery = useRecentMemos()
  const actions = useProjectActions(selected)

  const projects = projectsQuery.data ?? []
  const marks = marksQuery.data ?? {}
  const recent = recentQuery.data ?? []
  const detailProject = projects.find((p) => p.id === detailId) ?? null

  const notifyError = useCallback(
    (err: unknown) => {
      toast.show(t('toast.actionFailed', { message: err instanceof Error ? err.message : String(err) }))
    },
    [toast, t],
  )

  /* 检索结果跳转：定位到日期与卡片（托盘小窗 → 主窗口实时联动） */
  useEffect(() => {
    window.__vinmicaGotoDate = (date: string, projectId: number) => {
      setSelected(date)
      setDetailId(projectId)
    }
    return () => {
      delete window.__vinmicaGotoDate
    }
  }, [])

  /* ---------- 项目 ---------- */
  const handleCreate = async (title: string, category: CategoryDef, accent: string) => {
    try {
      const project = await actions.create({
        target_date: selected,
        title,
        category_tag: category.label,
        accent_color: accent, // '' = 跟随分类（主题圆点映射）
      })
      setFreshId(project.id)
      setTimeout(() => setFreshId((cur) => (cur === project.id ? null : cur)), 500)
    } catch (err) {
      notifyError(err)
    }
  }

  const guard = (fn: () => Promise<unknown>) => () => void fn().catch(notifyError)

  const handleRemove = (project: Project) =>
    guard(async () => {
      await actions.softDelete(project)
      if (detailId === project.id) setDetailId(null)
      toast.show(t('toast.deletedUndo'), {
        label: t('common.undo'),
        run: () =>
          guard(async () => {
            await actions.restore(project)
            toast.show(t('toast.restored'))
          })(),
      })
    })()

  const handleUndoRollover = (project: Project) =>
    guard(async () => {
      const result = await actions.undoRollover(project)
      toast.show(t('toast.rolledBack', { date: result.target_date }))
    })()

  const handleRemoveStep = (project: Project, step: Step) =>
    guard(async () => {
      await actions.softDeleteStep(project, step)
      toast.show(t('toast.stepDeletedUndo'), {
        label: t('common.undo'),
        run: () =>
          guard(async () => {
            await actions.restoreStep(project, step)
            toast.show(t('toast.stepRestored'))
          })(),
      })
    })()

  const handleSetTheme = (next: ThemeMode) => {
    if (next === mode) return
    void setProfile(next, paletteId).catch(notifyError)
  }

  const handleSetLang = (next: Lang) => {
    if (next !== lang) setLang(next)
  }

  const handleTimezoneChange = (tz: string) => {
    setTimezone(tz)
    void bridge.updateSetting('ui.timezone', tz).catch(() => undefined)
  }

  const handleCollapsedChange = (collapsed: boolean) => {
    setSidebarCollapsed(collapsed)
    void bridge.updateSetting('ui.sidebarCollapsed', collapsed ? '1' : '0').catch(() => undefined)
  }

  const doneCount = projects.filter((p) => p.is_completed).length
  const todoCount = projects.length - doneCount
  const ideaCount = projects.filter((p) => p.memo_markdown.trim().length > 0).length

  return (
    <div className="glass-root relative flex h-screen overflow-hidden">
      {/* 流光呼吸背景（纯 transform，零重排 / 低 GPU） */}
      <div className="aurora-layer">
        <div className="aurora-blob aurora-blob--a" />
        <div className="aurora-blob aurora-blob--b" />
        <div className="aurora-blob aurora-blob--c" />
      </div>

      <AppSidebar
        selected={selected}
        theme={mode}
        lang={lang}
        timezone={timezone}
        collapsed={sidebarCollapsed}
        settingsActive={settingsOpen}
        onSelectDate={setSelected}
        onSetTheme={handleSetTheme}
        onSetLang={handleSetLang}
        onTimezoneChange={handleTimezoneChange}
        onCollapsedChange={handleCollapsedChange}
        onOpenSettings={() => setSettingsOpen((v) => !v)}
      />

      {/* 主内容列：⑤ 拖拽区 + ④ 窗口按钮（右上） */}
      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="pywebview-drag-region flex items-center justify-end px-5 pb-1 pt-3">
          <div className="no-drag">
            <WindowControls />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-5 pb-10 pt-2">
          {settingsOpen ? (
            <SettingsCenter
              open={settingsOpen}
              alarmCreate={settingsAlarmCreate}
              variant="view"
              onOpenAbout={() => setAboutOpen(true)}
              onUpdateFound={setUpdateInfo}
              onClose={() => {
                setSettingsOpen(false)
                setSettingsAlarmCreate(false)
              }}
            />
          ) : (
        <div className="grid grid-cols-1 items-start gap-4 wide:grid-cols-[minmax(300px,360px)_1fr]">
          {/* 左栏：时间与提醒中枢（日历 + 焦点舱 + 闹钟快捷卡 + 专注） */}
          <div className="flex flex-col gap-3">
            <CalendarPanel
              selected={selected}
              marks={marks}
              onSelect={setSelected}
              categoryColor={catVarFor}
            />
            <TimeCockpit date={selected} doneCount={doneCount} total={projects.length} />
            <AlarmQuickCard
              onOpenAlarms={() => setSettingsOpen(true)}
              onNewAlarm={() => {
                setSettingsAlarmCreate(true)
                setSettingsOpen(true)
              }}
            />
            <FocusTimer />
          </div>

          {/* 右栏：横向 Bento 概览行 + 录入台 + 小卡网格 */}
          <section className="flex flex-col gap-3">
            <div className="grid grid-cols-2 items-start gap-3 lg:grid-cols-4">
              <StatCard label={t('card.inProgress')} value={todoCount} dot="var(--color-accent)" />
              <StatCard label={t('card.ideaSparks')} value={ideaCount} dot="var(--cat-idea)" />
              <div className="col-span-2">
                <RecentInspiration
                  items={recent}
                  onOpen={(projectId, date) => {
                    setSelected(date)
                    setDetailId(projectId)
                  }}
                />
              </div>
            </div>

            <QuickInput onCreate={handleCreate} />

            <div
              key={selected}
              className="anim-fade-in grid grid-cols-1 items-start gap-3 sm:grid-cols-2 2xl:grid-cols-3"
            >
              {projects.length === 0 ? (
                <div className="bento-card px-5 py-12 text-center text-t4 text-ink-soft sm:col-span-2 2xl:col-span-3">
                  {projectsQuery.isLoading ? t('common.loading') : t('common.emptyDay')}
                </div>
              ) : (
                projects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    fresh={freshId === project.id}
                    onOpen={() => setDetailId(project.id)}
                    onToggleDone={guard(() => actions.toggleDone(project))}
                    onRemove={() => handleRemove(project)}
                    onUndoRollover={() => handleUndoRollover(project)}
                  />
                ))
              )}
            </div>
          </section>
        </div>
          )}
        </main>
      </div>

      <ProjectDetail
        project={detailProject}
        onClose={() => setDetailId(null)}
        onRename={(title) => detailProject && guard(() => actions.rename(detailProject, title))()}
        onToggleDone={() => detailProject && guard(() => actions.toggleDone(detailProject))()}
        onRemove={() => detailProject && handleRemove(detailProject)}
        onUndoRollover={() => detailProject && handleUndoRollover(detailProject)}
        onAddStep={(content) =>
          detailProject && guard(() => actions.addStep(detailProject, content))()
        }
        onToggleStep={(step) =>
          detailProject && guard(() => actions.toggleStep(detailProject, step))()
        }
        onUpdateStep={(step, content) =>
          detailProject && guard(() => actions.updateStep(detailProject, step, content))()
        }
        onRemoveStep={(step) => detailProject && handleRemoveStep(detailProject, step)}
        onMemoSave={(value) =>
          detailProject && guard(() => actions.saveMemo(detailProject, value))()
        }
      />

      <AlarmRing />

      {aboutOpen && <AboutDialog onClose={() => setAboutOpen(false)} />}

      {updateInfo && <UpdateDialog info={updateInfo} onClose={() => setUpdateInfo(null)} />}

      <ResizeGrips />
    </div>
  )
}
