/** 分类定义与低饱和强调色（Bento 禅意 Mono 色系）。 */

export interface CategoryDef {
  label: string
  color: string
}

export const CATEGORIES: CategoryDef[] = [
  { label: '工作', color: '#8A9AA2' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { label: 'Idea', color: '#C79A6B' },
  { label: '日常', color: '#8FA98C' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
]

export const DEFAULT_CATEGORY_LABEL = '日常'  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）

export interface WindowPreset {
  label: string
  width: number
  height: number
}

/** 预设分辨率胶囊（托盘小窗 / 主窗口设置菜单共用；不低于最小窗口 640×560） */
export const WINDOW_PRESETS: WindowPreset[] = [
  { label: '贴纸小窗', width: 640, height: 620 },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { label: '标准工作台', width: 680, height: 760 },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { label: '宽屏看板', width: 960, height: 720 },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
]

export function colorForCategory(label: string): string {
  return CATEGORIES.find((c) => c.label === label)?.color ?? '#8A9A8B'
}

const CATEGORY_VAR: Record<string, string> = {
  '工作': '--cat-work',  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  Idea: '--cat-idea',
  '日常': '--cat-life',  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
}

/** 状态圆点映射变量：随禅意配色（palette）换肤（desktop/themes.json 驱动）。 */
export function catVarFor(label: string): string {
  return `var(${CATEGORY_VAR[label] ?? '--cat-life'})`
}

export interface AccentOption {
  name: string
  value: string
}

/** 配色小弹框色板（低饱和 10 色；空值 = 跟随分类，走主题圆点映射） */
export const ACCENT_OPTIONS: AccentOption[] = [
  { name: '雾蓝', value: '#8A9AA2' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '苔绿', value: '#8FA98C' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '陶土', value: '#C79A6B' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '黛青', value: '#6F8A96' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '赤陶', value: '#B57F63' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '麦黄', value: '#B9A469' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '松石', value: '#6B9C8F' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '藕粉', value: '#C09292' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '紫雾', value: '#9D8FB5' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
  { name: '橄榄', value: '#939B6E' },  // i18n-exempt 数据键/产品样名（category_tag 与配色样名）
]
