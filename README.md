[English](README.md) | [简体中文](README.zh-CN.md)

<p align="center">
  <img src="logo.svg" alt="VIN-Mica logo" width="88" height="88">
</p>

<h1 align="center">VIN-Mica</h1>

<p align="center">Tomorrow's planner & idea notes · 明日计划与灵感便签</p>

---

A small desktop app for planning tomorrow and jotting down ideas as they come. Everything is stored locally on your computer, works offline, and stays out of your way.

**Beta 0.1.0** · Windows 10/11 · MIT License

## Features

- **Plan cards** — organize tomorrow's tasks on a clean card workbench, with a detail drawer for notes and steps.
- **Rollover** — unfinished items carry over to today automatically; one click undoes it if you changed your mind.
- **Alarms & focus timer** — recurring reminders with offline sounds, plus a simple focus timer.
- **Tray quick window** — one click on the tray icon opens a mini window for quick glances.
- **Themes** — light/dark modes, several color schemes, adjustable font size and density.
- **Safe deletes** — a recycle bin keeps everything recoverable, and backups are one click away.
- **Bilingual** — English and 简体中文.
- **Auto-update** — checks GitHub Releases for new versions and installs them for you.

## Install

1. Download `VIN-Mica-v0.1.1-win64.zip` from [Releases](https://github.com/Vixent-Li/vin-mica/releases) and unzip it anywhere.
2. If the app asks, run `install-redist.ps1` once to install WebView2 Runtime / VC++ x64.
3. Run `VIN-Mica.exe`. Your data lives in the `data/` folder next to it.

## Development

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt
cd frontend ; npm install ; npm run dev
```

More on packaging and releases: [`packaging/README.md`](packaging/README.md).

## License

MIT — see [LICENSE](LICENSE). © 2026 VINLAB.
