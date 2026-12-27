# -*- mode: python ; coding: utf-8 -*-
"""VIN-Mica 桌面壳打包规格（PyInstaller onedir · 窗口模式）。

- 数据文件保持源码树布局（backend/ + frontend/out），由 backend/paths.py 统一解析：
  资源在 ``_internal``（只读），用户数据 ``data/`` 落 exe 同级（便携目录，可写）；
- exe 图标 = backend/assets/vin-mica.ico；
- 运行时前置：WebView2 Runtime + VC++ x64（见 packaging/install-redist.ps1）。
"""
from pathlib import Path

ROOT = Path(SPECPATH).resolve().parent  # projects/vin-mica（SPECPATH = 本 spec 所在目录 packaging/）

a = Analysis(
    [str(ROOT / "backend" / "main.py")],
    pathex=[str(ROOT / "backend")],
    binaries=[],
    datas=[
        (str(ROOT / "backend" / "assets"), "backend/assets"),
        (str(ROOT / "backend" / "themes.json"), "backend"),
        (str(ROOT / "backend" / "schema.sql"), "backend"),
        (str(ROOT / "frontend" / "out"), "frontend/out"),
    ],
    hiddenimports=[
        "webview",
        "webview.platforms.winforms",
        "webview.platforms.edgechromium",
        "webview.platforms.win32",
        "clr",
        "pythonnet",
        "clr_loader",
        "pystray._win32",
        "bottle",
    ],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=["tkinter", "unittest", "pydoc"],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="VIN-Mica",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=False,
    disable_windowed_traceback=False,
    icon=str(ROOT / "backend" / "assets" / "vin-mica.ico"),
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="VIN-Mica",
)
