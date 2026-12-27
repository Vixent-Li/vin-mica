# Changelog

All notable changes to VIN-Mica are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Beta 0.1.0] - 2026-12-28

初始 Beta 版本：自动更新（GitHub Releases 检查与自更新）、家族侧栏、中英双语与明暗双态。
下文为早期产品演进记录（保留备查）。

## [0.8.0] - 2026-12-27

### Added
- Alarm & reminder system: `alarms` table (once / daily / weekdays / custom repeat, per-alarm sound, optional project link, soft delete), a 5-second background scheduler with same-minute dedupe, Windows toast notifications, and a Glass ring overlay with "Snooze 5 min" / "Dismiss"
- Offline soothing sound library: three synthesized WAV presets (Morning Singing Bowl / Soft Marimba / Gentle Wind Chimes, 44.1 kHz 16-bit, −6 dBFS peak) with in-app preview / stop and custom MP3-WAV upload through the native file dialog into `data/alarms/`
- Focus timer: 25 / 45 / custom-minute capsules with a backend-driven countdown, gentle sound cue at the end, and today's session count and minutes
- Next-alarm quick card on the left rail with live countdown and one-click "New alarm" shortcut

### Changed
- Layout rebalanced: left rail slimmed to the unified calendar + time cockpit + alarm quick card + focus capsule; stat micro-cards and recent inspiration moved into a horizontal Bento overview row above the quick input on the right
- Dates now localize with the interface language (`Dec 27 · Sun` in English, `12月27日 · 周日` in Chinese)
- Duplicated "This week" strip removed from the calendar panel

### Fixed
- Close-confirm modal escaping its clipped container (backdrop-filter containing block) by moving to a top-level Portal

## [0.7.0] - 2026-12-27

First open-source release.

### Added
- Native Windows DWM Glass material (Mica / Acrylic via `DWMWA_SYSTEMBACKDROP_TYPE`), with restrained `blur(≤12px)` reserved for floating layers only
- Internationalization: English and 简体中文, switchable in settings and persisted
- TanStack Query data layer for bridge caching, optimistic updates, and cross-panel invalidation
- Settings Center (appearance / window / behavior / data) with UI accent decoupled from note category colors — 6 UI schemes
- Light and dark app icon sets: multi-size ICO (16–256) plus tray icons that follow the active theme mode
- Open-source packaging: bilingual README, MIT license, changelog, issue templates, GitHub Actions CI

### Changed
- **Renamed the app from Notey to VIN-Mica** across the window title, tray, launchers, and assets
- Visual language converged on translucent glass / liquid rather than the earlier mica-cloud look

## [0.6.0]

### Added
- Small-card grid workbench with a Glass detail drawer for focused editing
- Unified calendar panel (month navigation + week strip + todo marks), replacing the duplicated calendar widgets
- Spacing scale (4 / 8 / 12 / 16 / 24 / 32) with three density levels: compact / standard / relaxed
- Window controls (minimize / maximize / close) with a custom close-confirm modal and remembered `close_behavior`
- Palette popover rendered through a Portal with boundary flipping, fixing clipped pickers

### Changed
- Long-row layouts converted to the card grid; detail editing moved into the drawer

## [0.5.0]

### Added
- Five-level type scale (42 / 22 / 18 / 15 / 13 px) with a 13 px floor
- Asymmetric Bento layout: time cockpit + week overview + recent memos on the left, quick input + card matrix on the right
- Ripple, breathing-light, and jelly-easing micro-interactions (`cubic-bezier(0.34, 1.36, 0.64, 1)`)

### Changed
- Visual system rebuilt on groove-free pure geometric lines and high-contrast audits (ink ≥ 7:1, check marks ≥ 3:1)

## [0.4.0]

### Added
- Mica glass card surfaces with inset ice highlights, fine dot texture, and pointer-following sheen
- Font scaling from 90% to 130% (A− / A+ and Ctrl+= / Ctrl+−), persisted
- App icon pipeline: programmatic "N" mark rendered into a six-size ICO (16–256)

### Changed
- Aurora shimmer effects moved to pure `transform` animation for zero layout cost

## [0.3.0]

### Added
- Tray quick window: single-click to pop up, double-click for the main window, auto-hide 300 ms after losing focus, with search, recycle bin, and backup access
- Dual-dimension theming: light/dark × base palettes, externalized in `desktop/themes.json` and broadcast to all windows
- First-frame theme bootstrap script to prevent color flash on startup

## [0.2.0]

### Added
- PyWebView bridge contract: unified `{ok, data?, error?}` envelope over `window.pywebview.api`
- Bento main view: project cards, steps, memos, custom toast, and calendar
- Cross-day rollover of unfinished projects (auto carry-over with one-click undo, tracking `rollover_origin_date` / `rollover_count`)

## [0.1.0]

### Added
- Project skeleton and engineering guardrails (`Agent.md`)
- SQLite schema: `projects` / `project_steps` / `app_settings`, WAL mode, soft delete via `deleted_at`
- Offline font pipeline: Noto Sans SC sliced into local WOFF2 subsets — zero runtime CDN
