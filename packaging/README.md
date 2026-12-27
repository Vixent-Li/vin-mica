# VIN-Mica 打包发布（packaging/）

> 打包链路是**子项目自带**的（脱离 VINLAB 可独立打包推送 GitHub）；其他 `vin-xxx` 桌面壳子项目可整体复制本目录作为模板。

## 前置

| 项 | 要求 |
| --- | --- |
| Node.js | 20+（`frontend` 静态导出，含四道门禁 prebuild） |
| Python | 3.10+，`backend\.venv` 已初始化并 `pip install -r backend\requirements.txt` |
| 运行库 | 目标机需 WebView2 Runtime + VC++ x64（`install-redist.ps1` 预检/静默安装） |

## 构建发布包

```powershell
cd projects\vin-mica
.\packaging\build-package.ps1            # 门禁 + 冒烟 + 静态导出 + PyInstaller + 产物校验 + zip
.\packaging\build-package.ps1 -PackOnly  # 仅产物校验与打包（复打包）
.\packaging\build-package.ps1 -SkipSmoke # 跳过业务冒烟（不推荐）
```

**流水线**：`check:all`（字体/字号地板/i18n/令牌）→ `scripts/smoke_test.py`（42 项业务冒烟，临时库）→
`npm run build`（`out/`）→ `PyInstaller packaging/vin-mica.spec`（onedir 窗口模式）→ 产物校验 → `release/`。

**产物校验（发布校验自动化，失败即阻断）**：`VIN-Mica.exe` 存在 · 字库 **315 片** + `fonts.manifest.json`（L1 §1.5 打包必须含 fonts/）· 构建 HTML **零外链**（离线红线）· themes.json/schema.sql/图标/3 款音效齐备。

**输出**：
```
dist\VIN-Mica\                  # 可直接运行的便携目录（VIN-Mica.exe + _internal\）
release\VIN-Mica-v<版本>-win64.zip   # 发布包（含 install-redist.ps1）
release\VIN-Mica-v<版本>-win64.zip.sha256
```

## 产物布局与数据目录

- `_internal\` = 只读资源（`frontend\out\` 静态站（含 fonts/）、`backend\assets\`、`themes.json`、`schema.sql`），与源码树同布局，由 `backend\paths.py` 统一解析；
- **用户数据**（`data\vin-mica.db`、`data\backups\`、`data\alarms\` 自定义闹钟音源、崩溃日志）落在 **exe 同级 `data\`**（便携目录语义，可随手备份整个文件夹）；
- 端口：打包态无 `vin.manifest.json`，静态服务回退 **8101**（仅绑定 127.0.0.1；被占用则自动随机端口并记录日志）。

## 目标机安装（运行库）

```powershell
# 发布包根目录（安装包二进制放同目录或 VINLAB redist\）：
.\install-redist.ps1             # 检测 + 静默安装缺失项
.\install-redist.ps1 -CheckOnly  # 只检测
```

安装包二进制**不入库**（`redist/*` gitignore），文件名与静默参数见 VINLAB 工作区 `redist\README.md`。

## 发布清单（对齐 docs/universal-standards.md §4 / §1.5）

1. `npm run check:all` 全绿（fonts / type-floor / i18n / tokens）
2. `python scripts\smoke_test.py` 42/42
3. 产物校验全过（字库 315 片入包、零外链）
4. `release\*.zip` + `.sha256` 归档；上传前用 `Get-FileHash` 复核
5. GUI 手工清单（换肤双窗同步 / 托盘双击 / 字号缩放 / 闹钟响铃）抽验一遍

## 发布规范（GitHub Releases · 自动更新通道 A）

> 应用内「检查更新 / 自动更新」按本规范取版本与发布包（`backend/updater.py`，协议见工作区 `docs/update-design.md`）。

- **仓库**：`https://github.com/Vixent-Li/vin-mica`（公开仓库，检查免鉴权，限额 60 次/时/IP）；
- **tag**：`v0.1.0`（release 标题写 `Beta 0.1.0`；更新器按数字版本比对，tag 写 `Beta 0.1.0` 也兼容）；
- **必备资产**（与 build-package.ps1 产物同名，缺一不可；资产名永远用数字版本）：
  - `VIN-Mica-v0.1.0-win64.zip`（便携包：顶层 `VIN-Mica/` = exe + `_internal/`）
  - `VIN-Mica-v0.1.0-win64.zip.sha256`（`hash  文件名` 格式）
- **更新日志**写入 release body（应用内更新弹窗展示）；
- 便携包走**通道 A**：应用内 PowerShell 自更新（备份→覆盖→重启→失败回滚，`data/` 永不触碰）；
- 通道 B（`setup.exe` 静默升级）待 setup.exe 落地后启用，届时 release 增挂 `setup.exe` 资产。

## 疑难

- **启动白屏/崩溃**：看 exe 同级 `data\vin-mica-crash.log`；窗口模式下 print 已屏蔽，异常统一落盘并弹系统错误框。
- **WebView2 缺失**：Win11 通常预装；Win10 用 `install-redist.ps1` 静默装（Evergreen Standalone x64）。
- **exe 图标/版本信息**：图标 = `backend\assets\vin-mica.ico`（`scripts\generate_icon.py` 幂等再生成）。
