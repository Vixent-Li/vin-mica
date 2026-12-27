[English](README.md) | [简体中文](README.zh-CN.md)

<p align="center">
  <img src="logo.svg" alt="VIN-Mica logo" width="88" height="88">
</p>

<h1 align="center">VIN-Mica</h1>

<p align="center">明日计划与灵感便签 · Tomorrow's planner & idea notes</p>

---

一款小小的桌面应用：给明天做计划，随手记下冒出来的想法。数据全部保存在本机，离线可用，不打扰你。

**Beta 0.1.0** · Windows 10/11 · MIT License

## 功能

- **计划卡片** —— 在清爽的卡片工作台上安排明天要做的事，详情抽屉里记步骤和备注。
- **跨日结转** —— 没做完的事自动顺延到今天，改主意了也能一键撤销。
- **闹钟与专注** —— 支持重复规则的提醒（附离线音效），还有一个简单的专注计时器。
- **托盘快捷窗** —— 单击托盘图标弹出迷你窗，随时瞄一眼。
- **换肤** —— 明暗模式、多套配色，字号与密度可调。
- **安全删除** —— 删除进回收站可随时恢复，还有一键备份。
- **中英双语** —— English / 简体中文。
- **自动更新** —— 自动检查 GitHub Releases 的新版本并完成安装。

## 安装

1. 从 [Releases](https://github.com/Vixent-Li/vin-mica/releases) 下载 `VIN-Mica-v0.1.0-win64.zip`，解压到任意位置。
2. 如应用提示，运行一次 `install-redist.ps1` 安装 WebView2 Runtime / VC++ x64。
3. 运行 `VIN-Mica.exe`。数据保存在旁边的 `data/` 文件夹里。

## 开发

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt
cd frontend ; npm install ; npm run dev
```

打包与发布说明见 [`packaging/README.md`](packaging/README.md)。

## 许可

MIT，详见 [LICENSE](LICENSE)。© 2026 VINLAB。
