<#
.SYNOPSIS
    VIN-Mica 打包发布流水线（发布校验自动化，L1 §4 / §1.5 口径）。
.DESCRIPTION
    门禁 check:all（字体/字号地板/i18n/令牌）→ 业务冒烟 smoke_test（42 项）→
    前端静态导出 → PyInstaller onedir → 产物校验（exe / 字库 315 片 / 零外链 / 资源齐备）→
    zip + SHA256 清单，输出到 release/。
.EXAMPLE
    .\packaging\build-package.ps1              # 全流程
    .\packaging\build-package.ps1 -SkipSmoke   # 跳过冒烟（不推荐）
    .\packaging\build-package.ps1 -PackOnly    # 跳过构建，仅产物校验与打包
#>
[CmdletBinding()]
param(
    [switch]$SkipSmoke,
    [switch]$PackOnly
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $PSScriptRoot
$VenvPy = Join-Path $Root 'backend\.venv\Scripts\python.exe'
$Dist = Join-Path $Root 'dist\VIN-Mica'
$Release = Join-Path $Root 'release'

function Fail([string]$Message) { Write-Host "[build-package][error] $Message" -ForegroundColor Red; exit 1 }

# ---------------------------------------------------------------- 前置
if (-not (Test-Path $VenvPy)) { Fail "缺少 backend\.venv（先执行：python -m venv backend\.venv + pip install -r backend\requirements.txt）" }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail "缺少 npm（Node.js 20+）" }
$manifest = Get-Content (Join-Path $Root 'vin.manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $manifest.version
Write-Host "[build-package] VIN-Mica v$version 开始打包"

# ---------------------------------------------------------------- 门禁 + 冒烟
if (-not $PackOnly) {
    Push-Location (Join-Path $Root 'frontend')
    try {
        npm run build                       # prebuild = check:all 四门禁，失败即阻断
        if ($LASTEXITCODE -ne 0) { Fail "前端构建 / 门禁未通过" }
    } finally { Pop-Location }

    if (-not $SkipSmoke) {
        & $VenvPy (Join-Path $Root 'scripts\smoke_test.py')
        if ($LASTEXITCODE -ne 0) { Fail "业务冒烟未通过" }
    }

    # PyInstaller 为构建期工具，缺则装入打包用 venv（不入 requirements）
    & $VenvPy -m pip show pyinstaller *> $null
    if ($LASTEXITCODE -ne 0) {
        Write-Host "[build-package] 安装 pyinstaller（构建期工具）"
        & $VenvPy -m pip install -q pyinstaller
        if ($LASTEXITCODE -ne 0) {
            & $VenvPy -m pip install -q pyinstaller --proxy http://127.0.0.1:7890
            if ($LASTEXITCODE -ne 0) { Fail "pyinstaller 安装失败" }
        }
    }

    & $VenvPy -m PyInstaller (Join-Path $PSScriptRoot 'vin-mica.spec') --noconfirm --clean --distpath (Join-Path $Root 'dist') --workpath (Join-Path $Root 'build')
    if ($LASTEXITCODE -ne 0) { Fail "PyInstaller 打包失败" }
}

# ---------------------------------------------------------------- 产物校验（发布校验自动化）
if (-not (Test-Path (Join-Path $Dist 'VIN-Mica.exe'))) { Fail "产物缺 VIN-Mica.exe" }
$index = Join-Path $Dist '_internal\frontend\out\index.html'
if (-not (Test-Path $index)) { Fail "产物缺前端静态导出" }
foreach ($res in @('_internal\backend\themes.json', '_internal\backend\schema.sql', '_internal\backend\assets\vin-mica.ico')) {
    if (-not (Test-Path (Join-Path $Dist $res))) { Fail "产物缺资源 $res" }
}
$sounds = (Get-ChildItem (Join-Path $Dist '_internal\backend\assets\sounds') -Filter *.wav -ErrorAction SilentlyContinue).Count
if ($sounds -lt 3) { Fail "产物缺离线音效（应 3 款，实 $sounds）" }
$fontsDir = Join-Path $Dist '_internal\frontend\out\fonts'
if (-not (Test-Path (Join-Path $fontsDir 'fonts.manifest.json'))) { Fail "产物缺字库清单 fonts.manifest.json（L1 §1.5 打包必须含 fonts/）" }
$woff2 = (Get-ChildItem $fontsDir -Recurse -Filter *.woff2).Count
if ($woff2 -ne 315) { Fail "字库切片数应 315，实 $woff2" }
$external = Select-String -Path (Get-ChildItem (Join-Path $Dist '_internal\frontend\out') -Filter *.html -Recurse) -Pattern 'https?://' -ErrorAction SilentlyContinue |
    Where-Object { $_.Line -notmatch 'w3\.org|json-schema|github\.com|opensource\.org' }
if ($external) { Fail "产物 HTML 存在外链（L1 离线红线）：$($external[0].Line.Trim())" }
Write-Host "[build-package] 产物校验通过：exe + 315 片字库 + 零外链 + 资源齐备 + 音效 $sounds 款"

# ---------------------------------------------------------------- 打包 zip + SHA256
New-Item -ItemType Directory -Force -Path $Release | Out-Null
$zip = Join-Path $Release "VIN-Mica-v$version-win64.zip"
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $Root 'dist\VIN-Mica') -DestinationPath $zip
Copy-Item (Join-Path $PSScriptRoot 'install-redist.ps1') (Join-Path $Release 'install-redist.ps1') -Force
$hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
Set-Content -Path "$zip.sha256" -Value "$hash  $(Split-Path $zip -Leaf)" -Encoding ascii

# ---------------------------------------------------------------- 轻量更新包（变更集：exe + 代码/界面资源）
# 字体与运行库沿用旧版（合并覆盖语义），体积约为全量包 1/3；依赖大版本变化时该包不发布，更新器自动回退全量包
$UpdStaging = Join-Path $Root 'build\update-staging'
if (Test-Path $UpdStaging) { Remove-Item $UpdStaging -Recurse -Force }
$UpdRoot = Join-Path $UpdStaging 'VIN-Mica'
New-Item -ItemType Directory -Path $UpdRoot -Force | Out-Null
Copy-Item (Join-Path $Dist 'VIN-Mica.exe') $UpdRoot
New-Item -ItemType Directory -Path (Join-Path $UpdRoot '_internal\frontend') -Force | Out-Null
Copy-Item (Join-Path $Dist '_internal\frontend\out') (Join-Path $UpdRoot '_internal\frontend\out') -Recurse -Force
Remove-Item (Join-Path $UpdRoot '_internal\frontend\out\fonts') -Recurse -Force -ErrorAction SilentlyContinue
Copy-Item (Join-Path $Dist '_internal\backend') (Join-Path $UpdRoot '_internal\backend') -Recurse -Force
$updZip = Join-Path $Release "VIN-Mica-v$version-update.zip"
if (Test-Path $updZip) { Remove-Item $updZip -Force }
Compress-Archive -Path (Join-Path $UpdStaging 'VIN-Mica') -DestinationPath $updZip
$updHash = (Get-FileHash $updZip -Algorithm SHA256).Hash.ToLower()
Set-Content -Path "$updZip.sha256" -Value "$updHash  $(Split-Path $updZip -Leaf)" -Encoding ascii

Write-Host ""
Write-Host "[build-package] 完成"
Write-Host "  产物目录 : $Dist"
Write-Host "  发布包   : $zip"
Write-Host "  轻量更新 : $updZip"
Write-Host "  SHA256   : $hash"
Write-Host "  运行库   : release\install-redist.ps1（WebView2 / VC++ 静默安装，包体旁放置安装包）"
exit 0
