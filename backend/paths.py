"""路径解析：开发态（backend/ 源码树）与打包态（PyInstaller onedir）统一布局。

- ``RESOURCE_ROOT`` 资源根（frontend/out 静态导出、backend/assets、themes.json、schema.sql）
  开发态 = 仓库根；打包态 = PyInstaller 解包目录（``sys._MEIPASS`` = ``_internal``），
  spec 收集数据文件时保持源码树布局（``backend/`` + ``frontend/out``），故两态的拼接公式一致。
- ``USER_ROOT`` 用户数据根（``data/``：数据库、备份、自定义闹钟音源）
  开发态 = 仓库根；打包态 = exe 同级目录（便携目录，可写）。
"""
from __future__ import annotations

import sys
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)

RESOURCE_ROOT = Path(sys._MEIPASS) if FROZEN else Path(__file__).resolve().parent.parent
USER_ROOT = Path(sys.executable).resolve().parent if FROZEN else RESOURCE_ROOT

BACKEND_RES = RESOURCE_ROOT / "backend"
FRONTEND_OUT = RESOURCE_ROOT / "frontend" / "out"
