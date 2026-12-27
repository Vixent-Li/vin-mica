/**
 * PyWebView 桥接客户端：统一解包 { ok, data?, error? } 契约。
 * - 桌面环境：window.pywebview.api.*（等待 pywebviewready）；
 * - npm run dev 等无桥环境：降级到内存 Mock，便于纯前端预览。
 */
import type { AppSettings, DateMarks, Project, Step, ThemeMode } from './types'
import type { ThemesConfig } from './themes'
import { translate } from './dict'

export interface CreateProjectPayload {
  target_date: string
  title: string
  category_tag?: string
  accent_color?: string
  memo_markdown?: string
}

export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface AppState {
  theme_mode: ThemeMode
  theme_palette: string
  ui_scheme: string
  rollover_policy: string
  always_on_top: boolean
  main_visible: boolean
  close_behavior: string
  density: number
  font_scale: number
  locale: string
}

export interface SearchResult {
  project_id: number
  target_date: string
  title: string
  category_tag: string
  match_field: 'title' | 'memo' | 'step'
  match_text: string
}

export interface TrashedProject {
  id: number
  target_date: string
  title: string
  category_tag: string
  deleted_at: string
  step_count: number
}

export interface TrashStep {
  id: number
  project_id: number
  content: string
  created_at: string
  deleted_at: string
  project_title: string
  target_date: string
}

export interface TrashData {
  projects: TrashedProject[]
  steps: TrashStep[]
}

export interface BackupInfo {
  path: string
  size: number
}

/* ---------- Phase 8：闹钟 / 音效 / 专注 ---------- */
export interface Alarm {
  id: number
  title: string
  alarm_time: string // HH:MM
  repeat_rule: 'once' | 'daily' | 'weekdays' | 'custom'
  repeat_days: string // custom：ISO 周一=1，逗号分隔
  sound_id: string
  is_enabled: boolean
  project_id: number | null
  created_at: string
  last_fired_at?: string | null
}

export interface CreateAlarmPayload {
  title: string
  alarm_time: string
  repeat_rule: string
  repeat_days?: string
  sound_id: string
  project_id?: number | null
}

export interface SoundInfo {
  id: string
  name: string
  kind: 'builtin' | 'custom'
  file: string // 静态服务 /sounds/<file>
}

export interface FiredAlarm {
  id: number
  title: string
  sound_file: string
  fired_at: string
}

export interface FocusState {
  active: boolean
  ends_at: string | null
  remaining: number
  sessions_today: number
  minutes_today: number
}

export interface RecentMemo {
  id: number
  title: string
  target_date: string
  category_tag: string
  memo_markdown: string
  updated_at: string
  snippet: string
}

/* ---------- 自动更新（GitHub Releases 通道 A，docs/update-design.md） ---------- */
export interface UpdateInfo {
  frozen: boolean
  current: string
  latest: string
  has_update: boolean
  zip_name: string
  zip_ready: boolean
  notes: string
  page_url: string
  published_at: string
}

export interface UpdateState {
  phase: 'idle' | 'downloading' | 'verifying' | 'ready' | 'applying' | 'error'
  received: number
  total: number
  message: string
  latest: string
}

type Envelope = { ok: boolean; data?: unknown; error?: string }
type PywebviewApi = Record<string, (...args: unknown[]) => Promise<unknown>>

declare global {
  interface Window {
    pywebview?: { api: PywebviewApi }
    /** 闹钟响铃广播（后端调度线程 → 主窗口） */
    __vinmicaAlarmFired?: (alarm: FiredAlarm) => void
    /** 专注结束广播 */
    __vinmicaFocusEnded?: (info: { sound_file: string; title?: string }) => void
  }
}

let apiPromise: Promise<PywebviewApi | null> | null = null

function resolveApi(): Promise<PywebviewApi | null> {
  if (apiPromise) return apiPromise
  apiPromise = new Promise((resolve) => {
    if (typeof window === 'undefined') return resolve(null)
    if (window.pywebview?.api) return resolve(window.pywebview.api)
    const started = Date.now()
    const finish = (api: PywebviewApi | null) => {
      window.clearInterval(poll)
      window.removeEventListener('pywebviewready', onReady)
      resolve(api)
    }
    const onReady = () => finish(window.pywebview?.api ?? null)
    // 事件 + 轮询双保险：避免错过 pywebviewready 或注入延迟导致误降级到 Mock
    const poll = window.setInterval(() => {
      if (window.pywebview?.api) finish(window.pywebview.api)
      else if (Date.now() - started > 2000) finish(null) // 无桥环境降级到 Mock
    }, 150)
    window.addEventListener('pywebviewready', onReady, { once: true })
  })
  return apiPromise
}

async function call<T>(method: string, ...args: unknown[]): Promise<T> {
  const api = await resolveApi()
  const raw = (api ? await api[method](...args) : await mockInvoke(method, args)) as Envelope
  if (!raw || typeof raw !== 'object' || typeof raw.ok !== 'boolean') return raw as T
  if (!raw.ok) throw new Error(raw.error || translate('bridge.callFailed', { method }))
  return raw.data as T
}

export const bridge = {
  getProjectsByDate: (targetDate: string) => call<Project[]>('get_projects_by_date', targetDate),
  createProject: (payload: CreateProjectPayload) => call<Project>('create_project', payload),
  updateProject: (projectId: number, fields: Record<string, unknown>) =>
    call<Project>('update_project', projectId, fields),
  softDeleteProject: (projectId: number) => call<{ id: number }>('soft_delete_project', projectId),
  restoreProject: (projectId: number) => call<Project>('restore_project', projectId),
  undoRollover: (projectId: number) =>
    call<{ id: number; target_date: string }>('undo_rollover', projectId),
  addStep: (projectId: number, content: string) => call<Step>('add_step', projectId, content),
  toggleStep: (stepId: number, isDone: boolean) => call<{ id: number }>('toggle_step', stepId, isDone),
  updateStep: (stepId: number, content: string) => call<{ id: number }>('update_step', stepId, content),
  softDeleteStep: (stepId: number) => call<{ id: number }>('soft_delete_step', stepId),
  restoreStep: (stepId: number) => call<Step>('restore_step', stepId),
  getSettings: () => call<AppSettings>('get_settings'),
  updateSetting: (key: string, value: string) => call<{ key: string }>('update_setting', key, value),
  getDateMarks: (start: string, end: string) =>
    call<DateMarks>('get_date_marks', start, end),
  setAlwaysOnTop: (value: boolean) => call<{ on_top: boolean }>('set_always_on_top', value),
  hideToTray: () => call<boolean>('hide_to_tray'),
  saveWindowBounds: () => call<WindowBounds>('save_window_bounds'),
  // ---------- Phase 6：密度 / 窗口三按钮 / 关闭行为 ----------
  setDensity: (value: number) => call<{ density: number }>('set_density', value),
  minimizeWindow: () => call<boolean>('minimize_window'),
  toggleMaximizeWindow: () => call<{ maximized: boolean }>('toggle_maximize_window'),
  closeWindow: (action: string, remember = false) =>
    call<{ action: string; remember: boolean }>('close_window', action, remember),
  // ---------- Phase 4：窗口分辨率 / 全局字号 ----------
  getWindowBounds: () => call<WindowBounds>('get_window_bounds'),
  resizeWindow: (x: number, y: number, width: number, height: number) =>
    call<WindowBounds>('resize_window', x, y, width, height),
  applyWindowSize: (width: number, height: number) =>
    call<{ width: number; height: number }>('apply_window_size', width, height, true),
  setFontScale: (value: number) => call<{ font_scale: number }>('set_font_scale', value),
  // ---------- Phase 8：闹钟 / 音效 / 专注 ----------
  getAlarms: () => call<Alarm[]>('get_alarms'),
  createAlarm: (payload: CreateAlarmPayload) => call<Alarm>('create_alarm', payload),
  updateAlarm: (id: number, fields: Partial<CreateAlarmPayload>) =>
    call<Alarm>('update_alarm', id, fields),
  deleteAlarm: (id: number) => call<{ id: number }>('delete_alarm', id),
  toggleAlarm: (id: number, enabled: boolean) => call<{ id: number }>('toggle_alarm', id, enabled),
  snoozeAlarm: (id: number) => call<{ next_at: string }>('snooze_alarm', id),
  dismissAlarm: (id: number) => call<{ id: number }>('dismiss_alarm', id),
  getSounds: () => call<SoundInfo[]>('get_sounds'),
  uploadSound: () => call<SoundInfo | null>('upload_sound'),
  getFocusState: () => call<FocusState>('get_focus_state'),
  startFocus: (minutes: number, title = '') =>
    call<{ ends_at: string }>('start_focus', minutes, title),
  stopFocus: () => call<{ sessions_today: number }>('stop_focus'),
  // ---------- Phase 3：主题 / 检索 / 回收站 / 小窗生命周期 ----------
  getThemes: () => call<ThemesConfig>('get_themes'),
  setThemeProfile: (mode: ThemeMode, paletteId: string, uiSchemeId = '') =>
    call<{ mode: string; palette_id: string; ui_scheme_id: string }>(
      'set_theme_profile',
      mode,
      paletteId,
      uiSchemeId,
    ),
  getAppState: () => call<AppState>('get_app_state'),
  searchProjects: (query: string) => call<SearchResult[]>('search_projects', query),
  getTrash: () => call<TrashData>('get_trash'),
  getRecentMemos: (limit = 4) => call<RecentMemo[]>('get_recent_memos', limit),
  exportBackup: () => call<BackupInfo>('export_backup'),
  showMainWindow: () => call<boolean>('show_main_window'),
  hideMainWindow: () => call<boolean>('hide_main_window'),
  toggleMainWindow: () => call<{ visible: boolean }>('toggle_main_window'),
  openInMain: (targetDate: string, projectId: number) =>
    call<boolean>('open_in_main', targetDate, projectId),
  notifyTrayBlur: () => call<boolean>('notify_tray_blur'),
  notifyTrayFocus: () => call<boolean>('notify_tray_focus'),
  quitApp: () => call<boolean>('quit_app'),
  // ---------- 自动更新（通道 A：GitHub Releases，check → download+校验 → apply+退出） ----------
  checkUpdate: () => call<UpdateInfo>('check_update'),
  startUpdateDownload: () => call<{ started: boolean; phase?: string }>('start_update_download'),
  getUpdateState: () => call<UpdateState>('get_update_state'),
  applyUpdate: () => call<{ ok: boolean; script: string; log: string }>('apply_update'),
}

/* ---------- 无桥环境内存 Mock（仅界面预览，不落盘；演示数据已清空） ---------- */

type MockProject = Project & { deleted?: boolean }

let mockSeq = 0
const mockSettings = {
  theme_mode: 'light' as ThemeMode,
  theme_palette: 'bamboo',
  ui_scheme: 'indigo',
}
const mockToday = new Date()
const iso = (offset: number) => {
  const d = new Date(mockToday)
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`
}

function mockProject(overrides: Partial<MockProject>): MockProject {
  mockSeq += 1
  return {
    id: mockSeq,
    target_date: iso(0),
    title: '未命名事项',  // i18n-exempt Dev Mock 演示数据
    category_tag: '日常',  // i18n-exempt Dev Mock 演示数据
    accent_color: '#8FA98C',
    memo_markdown: '',
    is_completed: false,
    sort_order: mockSeq,
    created_at: '',
    updated_at: '',
    rollover_origin_date: null,
    rollover_count: 0,
    steps: [],
    ...overrides,
  }
}

const mockDb: MockProject[] = []  // 演示数据已清空（2026-12-28）：Dev Mock 只保留机制，不再预置样例

async function mockInvoke(method: string, args: unknown[]): Promise<Envelope> {
  await new Promise((r) => setTimeout(r, 60))
  const done = (data?: unknown): Envelope => ({ ok: true, data })
  const today = iso(0)

  switch (method) {
    case 'get_projects_by_date': {
      const [date] = args as [string]
      if (date === today) {
        for (const p of mockDb) {
          if (!p.deleted && !p.is_completed && p.target_date < today) {
            p.rollover_origin_date = p.rollover_origin_date ?? p.target_date
            p.rollover_count += 1
            p.target_date = today
          }
        }
      }
      return done(mockDb.filter((p) => !p.deleted && p.target_date === date))
    }
    case 'create_project': {
      const [payload] = args as [Partial<MockProject>]
      const project = mockProject({ ...payload, steps: [] })
      mockDb.push(project)
      return done(project)
    }
    case 'update_project': {
      const [id, fields] = args as [number, Partial<MockProject>]
      const project = mockDb.find((p) => p.id === id)
      if (project) Object.assign(project, fields)
      return done(project)
    }
    case 'soft_delete_project': {
      const [id] = args as [number]
      const project = mockDb.find((p) => p.id === id)
      if (project) project.deleted = true
      return done({ id })
    }
    case 'restore_project': {
      const [id] = args as [number]
      const project = mockDb.find((p) => p.id === id)
      if (project) project.deleted = false
      return done(project)
    }
    case 'undo_rollover': {
      const [id] = args as [number]
      const project = mockDb.find((p) => p.id === id)
      if (project?.rollover_origin_date) {
        project.target_date = project.rollover_origin_date
        project.rollover_origin_date = null
        project.rollover_count = 0
      }
      return done({ id, target_date: project?.target_date })
    }
    case 'add_step': {
      const [projectId, content] = args as [number, string]
      const project = mockDb.find((p) => p.id === projectId)
      const step: Step = {
        id: 1000 + mockSeq,
        project_id: projectId,
        content,
        is_done: false,
        sort_order: project?.steps.length ?? 0,
        created_at: '',
      }
      project?.steps.push(step)
      return done(step)
    }
    case 'toggle_step':
    case 'update_step': {
      const [id] = args as [number]
      for (const p of mockDb) {
        const step = p.steps.find((s) => s.id === id)
        if (step) {
          if (method === 'toggle_step') step.is_done = Boolean(args[1])
          else step.content = String(args[1])
          return done({ id })
        }
      }
      return done({ id })
    }
    case 'soft_delete_step': {
      const [id] = args as [number]
      for (const p of mockDb) p.steps = p.steps.filter((s) => s.id !== id)
      return done({ id })
    }
    case 'restore_step':
      return done({ id: args[0] })
    case 'get_date_marks': {
      const [start, end] = args as [string, string]
      const marks: Record<string, { count: number; categories: string[] }> = {}
      for (const p of mockDb) {
        if (!p.deleted && !p.is_completed && p.target_date >= start && p.target_date <= end) {
          const entry = marks[p.target_date] ?? (marks[p.target_date] = { count: 0, categories: [] })
          entry.count += 1
          if (!entry.categories.includes(p.category_tag)) entry.categories.push(p.category_tag)
        }
      }
      return done(marks)
    }
    case 'get_settings':
      return done({
        theme: mockSettings.theme_mode,
        theme_mode: mockSettings.theme_mode,
        theme_palette: mockSettings.theme_palette,
        always_on_top: '0',
      })
    case 'update_setting':
      return done({ key: args[0] })
    case 'get_themes':
      return done({
        version: 1,
        default_palette: 'bamboo',
        default_ui_scheme: 'indigo',
        // Dev 预览用的最小色板（真实色板由 desktop/themes.json 提供）
        palettes: [
          { id: 'bamboo', name: '墨竹青 Bamboo', dot: '#7A8F7B', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'terracotta', name: '暖陶砂 Terracotta', dot: '#B57F63', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'mist', name: '静谧雾蓝 Mist Blue', dot: '#6F8A96', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'wabi', name: '侘寂亚麻 Wabi Linen', dot: '#97897A', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
        ],
        ui_schemes: [
          { id: 'indigo', name: '靛蓝 Indigo', dot: '#6C8CFF', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'jade', name: '青碧 Jade', dot: '#35E0C8', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'amethyst', name: '紫雾 Amethyst', dot: '#9D8FB5', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'rose', name: '藕粉 Rose', dot: '#C09292', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'amber', name: '麦金 Amber', dot: '#B9A469', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
          { id: 'sage', name: '苍绿 Sage', dot: '#8FA98C', light: {}, dark: {} },  // i18n-exempt Dev Mock 演示数据
        ],
      })
    case 'set_theme_profile': {
      const [mode, paletteId, schemeId] = args as [string, string, string]
      mockSettings.theme_mode = mode === 'dark' ? 'dark' : 'light'
      mockSettings.theme_palette = paletteId
      mockSettings.ui_scheme = schemeId || mockSettings.ui_scheme
      window.__vinmicaApplyTheme?.(mockSettings.theme_mode, paletteId, mockSettings.ui_scheme)
      return done({ mode, palette_id: paletteId, ui_scheme_id: mockSettings.ui_scheme })
    }
    case 'get_app_state':
      return done({
        theme_mode: mockSettings.theme_mode,
        theme_palette: mockSettings.theme_palette,
        ui_scheme: mockSettings.ui_scheme,
        rollover_policy: 'auto',
        always_on_top: false,
        main_visible: true,
        close_behavior: '',
        density: 1,
        font_scale: 1,
      })
    case 'search_projects': {
      const [query] = args as [string]
      const keyword = query.trim()
      const hits = mockDb
        .filter(
          (p) =>
            !p.deleted &&
            (p.title.includes(keyword) ||
              p.memo_markdown.includes(keyword) ||
              p.steps.some((s) => s.content.includes(keyword))),
        )
        .slice(0, 12)
        .map((p) => ({
          project_id: p.id,
          target_date: p.target_date,
          title: p.title,
          category_tag: p.category_tag,
          match_field: (p.title.includes(keyword) ? 'title' : 'memo') as 'title' | 'memo' | 'step',
          match_text: p.title,
        }))
      return done(hits)
    }
    case 'get_trash':
      return done({
        projects: mockDb
          .filter((p) => p.deleted)
          .map((p) => ({
            id: p.id,
            target_date: p.target_date,
            title: p.title,
            category_tag: p.category_tag,
            deleted_at: '',
            step_count: p.steps.length,
          })),
        steps: [],
      })
    case 'get_recent_memos':
      return done(
        mockDb
          .filter((p) => !p.deleted && p.memo_markdown.trim())
          .slice(0, Number(args[0] ?? 4))
          .map((p) => ({
            id: p.id,
            title: p.title,
            target_date: p.target_date,
            category_tag: p.category_tag,
            memo_markdown: p.memo_markdown,
            updated_at: '',
            snippet: p.memo_markdown.split('\n')[0],
          })),
      )
    case 'export_backup':
      return done({ path: 'data/backups/vin-mica-mock.db', size: 0 })
    case 'get_window_bounds':
      return done({ x: 40, y: 40, width: 1120, height: 760 })
    case 'resize_window':
    case 'apply_window_size':
      return done({ x: 0, y: 0, width: args[2] ?? args[0], height: args[3] ?? args[1] })
    case 'set_font_scale': {
      const [value] = args as [number]
      window.__vinmicaApplyFontScale?.(value)
      return done({ font_scale: value })
    }
    case 'set_density': {
      const [value] = args as [number]
      window.__vinmicaApplyDensity?.(value)
      return done({ density: value })
    }
    case 'minimize_window':
    case 'toggle_maximize_window':
    case 'close_window':
      return done(true)
    case 'get_alarms':
      return done([])
    case 'create_alarm':
    case 'update_alarm':
      return done({ id: 1, ...(args[0] as object) })
    case 'delete_alarm':
    case 'toggle_alarm':
    case 'dismiss_alarm':
      return done({ id: args[0] })
    case 'snooze_alarm':
      return done({ next_at: '' })
    case 'get_sounds':
      return done([
        { id: 'morning-bowl', name: 'Morning Singing Bowl', kind: 'builtin', file: 'morning-bowl.wav' },
        { id: 'soft-marimba', name: 'Soft Marimba', kind: 'builtin', file: 'soft-marimba.wav' },
        { id: 'gentle-chimes', name: 'Gentle Wind Chimes', kind: 'builtin', file: 'gentle-chimes.wav' },
      ])
    case 'upload_sound':
      return done(null)
    case 'get_focus_state':
      return done({ active: false, ends_at: null, remaining: 0, sessions_today: 0, minutes_today: 0 })
    case 'start_focus':
      return done({ ends_at: '' })
    case 'stop_focus':
      return done({ sessions_today: 0 })
    case 'check_update':
      // Dev Mock：无内嵌服务无发布通道，固定提示"已是最新"
      return done({
        frozen: false,
        current: 'Beta 0.1.0',
        latest: 'Beta 0.1.0',
        has_update: false,
        zip_name: '',
        zip_ready: false,
        notes: '',
        page_url: '',
        published_at: '',
      })
    case 'start_update_download':
      return { ok: false, error: 'dev mock: auto-update unavailable' }
    case 'get_update_state':
      return done({ phase: 'idle', received: 0, total: 0, message: '', latest: '' })
    case 'apply_update':
      return { ok: false, error: 'dev mock: auto-update unavailable' }
    default:
      return done(true)
  }
}
