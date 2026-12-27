# vin-mica-glass · VIN-Mica 设计风格声明（L2 取值层）

> **分层**（`docs/universal-standards.md` §7）：L1 平台契约（字体/字号地板/i18n/离线/语义色语义/门禁，不可突破）→ **L2 = 本声明 + `frontend/src/styles/pack.css`**（取值层，整包替换）→ L3 = 项目特化（`desktop/themes.json` 运行时换肤、品牌、版式）。
> **契约**：`vin.manifest.json → design.pack = "vin-mica-glass"`；声明源 `frontend/design.pack.json`；取值源 `frontend/src/styles/pack.css`（`[data-style="vin-mica-glass"]` 作用域）。

## 1. 视觉语言

云母玻璃（Glass / Liquid）：Bento 卡片工作台、冰晶内高光（inset 1px）、微点底纹（--mica-dot）、Aurora 流光呼吸（纯 transform）、Liquid Shimmer、水波涟漪、果冻缓入。

- **圆角**：`bento 16px / sm 10px / chip 999px`（L2 自由；chip 胶囊为产品特征）
- **动效**：`ease-soft cubic-bezier(0.22, 0.61, 0.36, 1) @220ms`；果冻 `ease-jelly (0.34, 1.36, 0.64, 1)`；Q 弹 `ease-bounce (0.34, 1.56, 0.64, 1)`；慢档 `320ms`
- **材质红线**：局部浮层 `backdrop-filter: blur(≤10px)`（Toast/顶栏/模态），禁全屏高半径模糊（元指令 4.3 修订版）

## 2. 字号阶梯（L2 阶梯 + L1 地板）

| 级 | 值 | 用途 |
| --- | --- | --- |
| t1 | 42px | 主视觉日期大字 / Bold |
| t2 | 22px | 品牌标识 / 重点项目标题 / 统计数字 |
| t3 | 18px | 常规项目卡片标题 / 计数 |
| t4 | 16px | 正文 / 输入 / 备注 |
| t5 | 15px | 辅助字 / 胶囊 / 角标 |
| — | 24 / 32px | 品牌字标（Logo wordmark） |

- `design.pack.json → type_scale = [15, 16, 18, 22, 24, 32, 42]`（`check-type-floor` 强制：任何字号 ∈ 阶梯且 ≥15px）
- **地板口径**：L1「≥15px」按 `--font-scale = 1` 基准值衡量；`--font-scale` 0.8~1.5（A-/A+ 与 Ctrl+= / Ctrl+-）为**用户舒适度功能**，缩放后的渲染值不受地板约束（用户自主选择，非规避手段）

## 3. 语义色（L1 语义不得漂移）

| 槽位 | 语义 | 说明 |
| --- | --- | --- |
| `--color-ok` | 完成 / 最新 / 正常 | 随 palette 微调（色族柔化） |
| `--color-warn` | 提醒 / 临期 / 有更新 | 状态色，默认**不随** palette 漂移 |
| `--color-stop` | 停用 / 已停止 | 状态色，默认不随 palette 漂移 |
| `--color-error` | 危险 / 删除 / 异常 | = `--color-danger` 语义别名（产品历史命名），随 palette 联动 |

> 如需某 palette 微调 warn/stop，可在 `desktop/themes.json` 对应 palette 的 light/dark 中追加同名键——运行时注入是泛化的（`Object.entries` 遍历），自动生效。

## 4. 与 L3 `desktop/themes.json` 的关系

- themes.json：**4 palettes × 明暗 × 14 变量**（bg/surface/surface-2/ink/ink-soft/line/accent/accent-soft/danger/ok/shadow-soft/cat-work/cat-idea/cat-life）+ **6 ui_schemes × 明暗 × 5 变量**（accent/accent-soft/cat-*）；手改保存重启即换肤（产品能力）。
- 注入链：themes.json → `set_theme_profile` → `__vinmicaApplyTheme` 双窗广播 → `applyThemeProfile` **内联注入** `documentElement`（内联优先级 > 本包作用域）→ localStorage 缓存 + 首帧引导脚本防闪色。
- **关系裁定**：本包只提供默认取值层；themes.json 是运行时覆盖层（L3）。二者同名槽位以「内联 > `[data-style]` 作用域」结算，互不冲突。

## 5. 槽位清单（pack.css）

- 色彩 12：bg / surface / surface-2 / ink / ink-soft / line / accent / accent-soft / danger / ok / scrim + 语义 3（warn / stop / error）
- 阴影 2：shadow-soft / shadow-hover（低高度、禁大面积）
- 玻璃 3：glass-edge / glass-edge-strong / glass-sheen
- 流光 4：aurora-a/b/c / shimmer-b
- 圆角 3：radius-bento / radius-sm / radius-chip
- 动效 5：ease-soft / ease-jelly / ease-bounce / duration-soft / duration-slow
- 标尺 2：font-scale / space-scale（运行时写入）
- 微观 3：check-mark / mica-dot / glow-follow

## 6. 平台登记与待办

- 同源三件套登记于 `shared-templates/style-packs/vin-mica-glass/`（style.css / design.pack.json / STYLE.md），经 `distribute-packs.ps1` 分发宿主。
- **槽位词表差异**：本包使用产品自有词表（bg/surface/ink-soft…），宿主风格包词表为 canvas/panel/dim…。供 scaffold 选用或 `/lab` 08 对照前，需补一份宿主槽位映射（同一取值双词表声明）并在 `PacksSection` 登记——见迁移方案 §5 待办。
