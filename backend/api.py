"""VIN-Mica 前后端桥接（PyWebView js_api）。

统一响应结构：``{"ok": bool, "data"?: Any, "error"?: str}``
- 所有读写走 Database 事务层；删除一律软删除（元指令 4.4）；
- 跨日结转：查询“今日”且 ``rollover_policy == 'auto'`` 时自动顺延（元指令 2）；
- 双维度主题：明暗基准 + 禅意配色（backend/themes.json），切换即跨窗口广播；
- 托盘小窗：失焦 300ms 自动隐藏（Phase 1 裁定），不销毁实例。
"""
from __future__ import annotations

import functools
import json
import threading
import time
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Callable

from database import DATA_DIR, Database
from paths import BACKEND_RES
import updater

VALID_CATEGORIES = {"工作", "Idea", "日常"}
DEFAULT_ACCENT = "#8A9A8B"
THEMES_PATH = BACKEND_RES / "themes.json"
POPOVER_BLUR_HIDE_DELAY = 0.3  # Phase 1 裁定：失焦 300ms 自动隐藏
MIN_WINDOW_WIDTH = 640  # 不支持超窄窗口：统一最小窗口尺寸（Phase 5 反馈）
MIN_WINDOW_HEIGHT = 560

# ---------- 音效库（内置 3 款 + 自定义 data/alarms/） ----------
SOUNDS_DIR = BACKEND_RES / "assets" / "sounds"
CUSTOM_SOUNDS_DIR = DATA_DIR / "alarms"
BUILTIN_SOUNDS = (
    ("morning-bowl", "Morning Singing Bowl", "morning-bowl.wav"),
    ("soft-marimba", "Soft Marimba", "soft-marimba.wav"),
    ("gentle-chimes", "Gentle Wind Chimes", "gentle-chimes.wav"),
)
AUDIO_SUFFIXES = {".mp3", ".wav", ".ogg"}


def list_sounds() -> list[dict]:
    sounds = [
        {"id": sound_id, "name": name, "kind": "builtin", "file": file}
        for sound_id, name, file in BUILTIN_SOUNDS
    ]
    if CUSTOM_SOUNDS_DIR.exists():
        for path in sorted(CUSTOM_SOUNDS_DIR.iterdir()):
            if path.suffix.lower() in AUDIO_SUFFIXES:
                sounds.append(
                    {"id": path.name, "name": path.stem, "kind": "custom", "file": path.name}
                )
    return sounds


def sound_file_for(sound_id: str) -> str:
    for sound in list_sounds():
        if sound["id"] == sound_id:
            return sound["file"]
    return BUILTIN_SOUNDS[0][2]


# ---------- 响应契约 ----------
def ok(data: Any = None) -> dict:
    return {"ok": True, "data": data}


def fail(message: str) -> dict:
    return {"ok": False, "error": message}


def envelope(func: Callable) -> Callable:
    """把 API 方法统一包成 {ok, data?, error?}，异常不外泄到前端。"""

    @functools.wraps(func)
    def wrapper(*args: Any, **kwargs: Any) -> dict:
        try:
            return ok(func(*args, **kwargs))
        except Exception as exc:  # noqa: BLE001 - 桥接层统一兜底
            return fail(f"{type(exc).__name__}: {exc}")

    return wrapper


def _check_date(value: Any) -> str:
    text = str(value or "").strip()
    try:
        datetime.strptime(text, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"日期格式必须为 YYYY-MM-DD: {text!r}") from exc
    return text


def _step_dict(row: dict) -> dict:
    return {
        "id": row["id"],
        "project_id": row["project_id"],
        "content": row["content"],
        "is_done": bool(row["is_done"]),
        "sort_order": row["sort_order"],
        "created_at": row["created_at"],
    }


def _project_dict(row: dict) -> dict:
    return {
        "id": row["id"],
        "target_date": row["target_date"],
        "title": row["title"],
        "category_tag": row["category_tag"],
        "accent_color": row["accent_color"],
        "memo_markdown": row["memo_markdown"],
        "is_completed": bool(row["is_completed"]),
        "sort_order": row["sort_order"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "rollover_origin_date": row.get("rollover_origin_date"),
        "rollover_count": int(row.get("rollover_count") or 0),
    }


# ---------- 主题配置（外置参数化，mtime 缓存，改完重启生效） ----------
_themes_cache: dict[str, Any] = {"mtime": None, "data": None}


def _load_themes() -> dict:
    try:
        mtime = THEMES_PATH.stat().st_mtime
    except OSError:
        mtime = None
    if _themes_cache["data"] is None or _themes_cache["mtime"] != mtime:
        if mtime is None:
            data = {"version": 1, "default_palette": "bamboo", "palettes": []}
        else:
            data = json.loads(THEMES_PATH.read_text(encoding="utf-8"))
        _themes_cache["mtime"] = mtime
        _themes_cache["data"] = data
    return _themes_cache["data"]


def theme_background_color(db: Database) -> str:
    """窗口初始窗体底色：跟随当前主题（用于首帧与 DWM 圆角外沿）。"""
    try:
        settings = db.get_all_settings()
        mode = settings.get("theme_mode", settings.get("theme", "light"))
        themes = _load_themes()
        palette_id = settings.get("theme_palette", themes.get("default_palette", "bamboo"))
        palette = next(
            (p for p in themes.get("palettes", []) if p.get("id") == palette_id), None
        )
        if palette:
            return palette.get(mode, {}).get("--color-bg", "#0d0f14")
    except Exception:  # noqa: BLE001
        pass
    return "#0d0f14"


class WindowRegistry:
    """主窗口 / 托盘小窗句柄登记 + 跨窗口 JS 广播（双向实时同步的基础）。"""

    def __init__(self) -> None:
        self.main = None
        self.tray = None
        self.main_visible = True
        self.main_maximized = False
        self.popover_visible = False
        self.on_quit: Callable[[], None] | None = None
        self.on_theme_change: Callable[[str], None] | None = None  # 明暗切换 → 图标热更新

    def all(self) -> list:
        return [window for window in (self.main, self.tray) if window is not None]

    def broadcast(self, script: str) -> None:
        for window in self.all():
            try:
                window.evaluate_js(script)
            except Exception:  # noqa: BLE001 - 单窗口失败不影响其他窗口
                pass


class JsApi:
    """暴露给前端的后端能力集合（pywebview 自动序列化返回值）。"""

    def __init__(self, db: Database, windows: WindowRegistry) -> None:
        self._db = db
        self._windows = windows
        self._popover_lock = threading.Lock()
        self._popover_timer: threading.Timer | None = None

    # ---------- 内部工具 ----------
    def _main_window(self):
        window = self._windows.main
        if window is None:
            raise RuntimeError("主窗口尚未初始化")
        return window

    def _project_payload(self, project_id: int) -> dict:
        row = self._db.get_project(project_id)
        if row is None:
            raise ValueError(f"项目不存在或已删除: {project_id}")
        data = _project_dict(row)
        data["steps"] = [_step_dict(s) for s in self._db.list_steps(project_id)]
        return data

    # ---------- 项目卡片 ----------
    @envelope
    def get_projects_by_date(self, target_date: str) -> list[dict]:
        target_date = _check_date(target_date)
        today = datetime.now().strftime("%Y-%m-%d")
        if target_date == today and self._db.get_setting("rollover_policy", "auto") == "auto":
            self._db.rollover_unfinished_to(today)
        projects = []
        for row in self._db.get_projects_with_steps(target_date):
            item = _project_dict(row)
            item["steps"] = [_step_dict(s) for s in row["steps"]]
            projects.append(item)
        return projects

    @envelope
    def create_project(self, payload: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValueError("payload 必须是对象")
        title = str(payload.get("title", "")).strip()
        if not title:
            raise ValueError("标题不能为空")
        category = str(payload.get("category_tag") or "日常")
        project_id = self._db.create_project(
            target_date=_check_date(payload.get("target_date")),
            title=title,
            category_tag=category if category in VALID_CATEGORIES else "日常",
            accent_color=str(payload.get("accent_color") or "").strip(),
            memo_markdown=str(payload.get("memo_markdown") or ""),
        )
        return self._project_payload(project_id)

    @envelope
    def update_project(self, project_id: int, fields: dict) -> dict:
        if not isinstance(fields, dict) or not fields:
            raise ValueError("fields 必须是非空对象")
        cleaned: dict[str, Any] = {}
        if "title" in fields:
            title = str(fields["title"]).strip()
            if not title:
                raise ValueError("标题不能为空")
            cleaned["title"] = title
        if "target_date" in fields:
            cleaned["target_date"] = _check_date(fields["target_date"])
        if "category_tag" in fields:
            category = str(fields["category_tag"])
            cleaned["category_tag"] = category if category in VALID_CATEGORIES else "日常"
        if "accent_color" in fields:
            cleaned["accent_color"] = str(fields["accent_color"]).strip()
        if "memo_markdown" in fields:
            cleaned["memo_markdown"] = str(fields["memo_markdown"] or "")
        if "is_completed" in fields:
            cleaned["is_completed"] = 1 if fields["is_completed"] else 0
        if "sort_order" in fields:
            cleaned["sort_order"] = int(fields["sort_order"])
        if not cleaned:
            raise ValueError("没有可更新的字段")
        self._db.update_project(int(project_id), **cleaned)
        return self._project_payload(int(project_id))

    @envelope
    def soft_delete_project(self, project_id: int) -> dict:
        project_id = int(project_id)
        self._db.soft_delete_project(project_id)
        return {"id": project_id}

    @envelope
    def restore_project(self, project_id: int) -> dict:
        project_id = int(project_id)
        self._db.restore_project(project_id)
        return self._project_payload(project_id)

    @envelope
    def undo_rollover(self, project_id: int) -> dict:
        origin = self._db.undo_rollover(int(project_id))
        if origin is None:
            raise ValueError("该项目没有可撤销的顺延记录")
        return {"id": int(project_id), "target_date": origin}

    # ---------- 子步骤 ----------
    @envelope
    def add_step(self, project_id: int, content: str) -> dict:
        content = str(content or "").strip()
        if not content:
            raise ValueError("步骤内容不能为空")
        project_id = int(project_id)
        if self._db.get_project(project_id) is None:
            raise ValueError(f"项目不存在或已删除: {project_id}")
        step_id = self._db.add_step(project_id, content)
        return _step_dict(self._db.get_step(step_id))  # type: ignore[arg-type]

    @envelope
    def toggle_step(self, step_id: int, is_done: bool) -> dict:
        step_id = int(step_id)
        self._update_step(step_id, is_done=bool(is_done))
        return {"id": step_id, "is_done": bool(is_done)}

    @envelope
    def update_step(self, step_id: int, content: str) -> dict:
        step_id = int(step_id)
        content = str(content or "").strip()
        if not content:
            raise ValueError("步骤内容不能为空")
        self._update_step(step_id, content=content)
        return {"id": step_id}

    @envelope
    def soft_delete_step(self, step_id: int) -> dict:
        step_id = int(step_id)
        self._db.soft_delete_step(step_id)
        return {"id": step_id}

    @envelope
    def restore_step(self, step_id: int) -> dict:
        step_id = int(step_id)
        self._db.restore_step(step_id)
        return _step_dict(self._db.get_step(step_id))  # type: ignore[arg-type]

    def _update_step(self, step_id: int, **fields: Any) -> None:
        if self._db.get_step(step_id) is None:
            raise ValueError(f"步骤不存在或已删除: {step_id}")
        self._db.update_step(step_id, **fields)

    # ---------- 全局检索 / 回收站（托盘小窗） ----------
    @envelope
    def search_projects(self, query: str, limit: int = 30) -> list[dict]:
        return self._db.search_projects(str(query or ""), int(limit))

    @envelope
    def get_trash(self) -> dict:
        return {
            "projects": self._db.list_trash(),
            "steps": self._db.list_trash_steps(),
        }

    @envelope
    def get_recent_memos(self, limit: int = 4) -> list[dict]:
        return self._db.list_recent_memos(int(limit))

    # ---------- 主题（明暗基准 × 禅意配色 × UI 主题配色） ----------
    @envelope
    def get_themes(self) -> dict:
        return _load_themes()

    @envelope
    def set_theme_profile(self, mode: str, palette_id: str, ui_scheme_id: str = "") -> dict:
        mode = str(mode or "").strip().lower()
        if mode not in ("light", "dark"):
            raise ValueError("mode 必须是 light / dark")
        themes = _load_themes()
        palette_ids = {p.get("id") for p in themes.get("palettes", [])}
        if palette_id not in palette_ids:
            raise ValueError(f"未知配色方案: {palette_id}")
        scheme_ids = {s.get("id") for s in themes.get("ui_schemes", [])}
        if ui_scheme_id and ui_scheme_id not in scheme_ids:
            raise ValueError(f"未知 UI 主题配色: {ui_scheme_id}")
        self._db.set_setting("theme_mode", mode)
        self._db.set_setting("theme", mode)  # 兼容 Phase 2 的读取方
        self._db.set_setting("theme_palette", palette_id)
        if ui_scheme_id:
            self._db.set_setting("ui_scheme", ui_scheme_id)
        # 双向同步：主窗口与托盘小窗同时收到换肤广播
        self._windows.broadcast(
            "window.__vinmicaApplyTheme && window.__vinmicaApplyTheme("
            f"{json.dumps(mode)}, {json.dumps(palette_id)}, {json.dumps(ui_scheme_id or '')})"
        )
        # 明暗切换 → 托盘/任务栏图标热更新（明暗双款 Logo）
        if self._windows.on_theme_change is not None:
            try:
                self._windows.on_theme_change(mode)
            except Exception:  # noqa: BLE001
                pass
        return {"mode": mode, "palette_id": palette_id, "ui_scheme_id": ui_scheme_id}

    # ---------- 设置 / 窗口状态 ----------
    @envelope
    def get_settings(self) -> dict:
        return self._db.get_all_settings()

    @envelope
    def update_setting(self, key: str, value: str) -> dict:
        key = str(key or "").strip()
        if not key:
            raise ValueError("key 不能为空")
        self._db.set_setting(key, str(value))
        return {"key": key}

    @envelope
    def get_date_marks(self, start: str, end: str) -> dict:
        return self._db.count_open_by_date(_check_date(start), _check_date(end))

    @envelope
    def get_app_state(self) -> dict:
        """托盘小窗 / 设置中心所需的聚合状态。"""
        settings = self._db.get_all_settings()
        themes = _load_themes()
        return {
            "theme_mode": settings.get("theme_mode", settings.get("theme", "light")),
            "theme_palette": settings.get("theme_palette", themes.get("default_palette", "bamboo")),
            "ui_scheme": settings.get("ui_scheme", themes.get("default_ui_scheme", "indigo")),
            "rollover_policy": settings.get("rollover_policy", "auto"),
            "always_on_top": settings.get("always_on_top", "0") == "1",
            "main_visible": self._windows.main_visible,
            "close_behavior": settings.get("close_behavior", ""),  # '' = 每次询问
            "density": float(settings.get("density", "1") or 1),
            "font_scale": float(settings.get("font_scale", "1") or 1),
            "locale": settings.get("locale", "zh-CN"),  # i18n 默认中文（VINLAB L1，2026-12-27 裁定）
        }

    @envelope
    def set_density(self, value: float) -> dict:
        """界面密度（间距标尺倍率），并实时广播到所有窗口。"""
        density = round(float(value), 2)
        if not (0.8 <= density <= 1.3):
            raise ValueError("density 必须在 0.80 ~ 1.30 之间")
        self._db.set_setting("density", f"{density:.2f}")
        self._windows.broadcast(
            f"window.__vinmicaApplyDensity && window.__vinmicaApplyDensity({density:.2f})"
        )
        return {"density": density}

    @envelope
    def set_always_on_top(self, value: bool) -> dict:
        flag = bool(value)
        self._main_window().on_top = flag  # pywebview 6：属性 setter 支持运行时切换
        self._db.set_setting("always_on_top", "1" if flag else "0")
        return {"on_top": flag}

    @envelope
    def save_window_bounds(self) -> dict:
        window = self._main_window()
        bounds = {
            "x": window.x,
            "y": window.y,
            "width": window.width,
            "height": window.height,
        }
        self._db.set_setting("window_main_bounds", json.dumps(bounds, ensure_ascii=False))
        return bounds

    @envelope
    def get_window_bounds(self) -> dict:
        window = self._main_window()
        return {
            "x": window.x,
            "y": window.y,
            "width": window.width,
            "height": window.height,
        }

    # ---------- 窗口分辨率 / 字号 ----------
    @envelope
    def resize_window(self, x: int, y: int, width: int, height: int) -> dict:
        """无边框窗口边缘/角拖拽缩放（ResizeGrip 调用；落盘由 moved/resized 防抖负责）。"""
        window = self._main_window()
        width = max(MIN_WINDOW_WIDTH, int(width))
        height = max(MIN_WINDOW_HEIGHT, int(height))
        window.move(int(x), int(y))
        window.resize(width, height)
        return {"x": int(x), "y": int(y), "width": width, "height": height}

    @envelope
    def apply_window_size(self, width: int, height: int, animate: bool = True) -> dict:
        """预设分辨率胶囊：平滑过渡到目标尺寸。"""
        window = self._main_window()
        width = max(MIN_WINDOW_WIDTH, int(width))
        height = max(MIN_WINDOW_HEIGHT, int(height))
        if animate:
            threading.Thread(
                target=self._animate_resize, args=(window, width, height), daemon=True
            ).start()
        else:
            window.resize(width, height)
        return {"width": width, "height": height}

    @staticmethod
    def _animate_resize(window, target_w: int, target_h: int, steps: int = 8, interval: float = 0.02) -> None:
        """果冻式缓入缩放（ease-out），8 步 ≈ 160ms。"""
        start_w, start_h = window.width, window.height
        for step in range(1, steps + 1):
            t = step / steps
            eased = 1 - (1 - t) ** 3
            try:
                window.resize(
                    int(start_w + (target_w - start_w) * eased),
                    int(start_h + (target_h - start_h) * eased),
                )
            except Exception:  # noqa: BLE001
                return
            time.sleep(interval)

    @envelope
    def set_font_scale(self, value: float) -> dict:
        """全局字号缩放（rem 根比例），并实时广播到所有窗口。"""
        scale = round(float(value), 2)
        if not (0.8 <= scale <= 1.5):
            raise ValueError("font_scale 必须在 0.80 ~ 1.50 之间")
        self._db.set_setting("font_scale", f"{scale:.2f}")
        self._windows.broadcast(
            f"window.__vinmicaApplyFontScale && window.__vinmicaApplyFontScale({scale:.2f})"
        )
        return {"font_scale": scale}

    # ---------- 窗口生命周期（主窗口显隐 / 最小化·最大化·关闭 / 小窗定位 / 退出） ----------
    @envelope
    def minimize_window(self) -> bool:
        """最小化到任务栏（保留任务栏窗口）。"""
        self._main_window().minimize()
        return True

    @envelope
    def toggle_maximize_window(self) -> dict:
        """最大化 / 还原切换，返回切换后的状态。"""
        window = self._main_window()
        self._windows.main_maximized = not self._windows.main_maximized
        if self._windows.main_maximized:
            window.maximize()
        else:
            window.restore()
        return {"maximized": self._windows.main_maximized}

    @envelope
    def close_window(self, action: str = "", remember: bool = False) -> dict:
        """关闭按钮行为：'tray' 最小化到托盘 / 'quit' 直接退出。

        action 为空表示按已记忆偏好执行（close_behavior），仍为空则前端先弹确认框。
        remember=True 时把 action 记为长期偏好（设置中可改）。
        """
        action = str(action or "").strip().lower()
        if action not in ("", "tray", "quit"):
            raise ValueError("action 必须是 tray / quit")
        if remember and action:
            self._db.set_setting("close_behavior", action)
        effective = action or self._db.get_setting("close_behavior", "")
        if effective == "tray":
            self._main_window().hide()
            self._windows.main_visible = False
        elif effective == "quit":
            if self._windows.on_quit is not None:
                threading.Thread(target=self._windows.on_quit, daemon=True).start()
        return {"action": effective, "remember": bool(remember)}

    @envelope
    def show_main_window(self) -> bool:
        window = self._main_window()
        window.show()
        window.restore()
        self._windows.main_visible = True
        return True

    @envelope
    def hide_main_window(self) -> bool:
        self._main_window().hide()
        self._windows.main_visible = False
        return True

    @envelope
    def toggle_main_window(self) -> dict:
        visible = not self._windows.main_visible
        window = self._main_window()
        if visible:
            window.show()
            window.restore()
        else:
            window.hide()
        self._windows.main_visible = visible
        return {"visible": visible}

    @envelope
    def hide_to_tray(self) -> bool:
        self._main_window().hide()
        self._windows.main_visible = False
        return True

    @envelope
    def open_in_main(self, target_date: str, project_id: int) -> bool:
        """从检索结果跳转：唤起主窗口并定位到日期与卡片。"""
        target_date = _check_date(target_date)
        window = self._main_window()
        window.show()
        window.restore()
        self._windows.main_visible = True
        window.evaluate_js(
            "window.__vinmicaGotoDate && window.__vinmicaGotoDate("
            f"{json.dumps(target_date)}, {int(project_id)})"
        )
        if self._windows.tray is not None:
            self._windows.tray.hide()
            self._windows.popover_visible = False
        return True

    @envelope
    def notify_tray_blur(self) -> bool:
        """小窗失焦：300ms 后仍未回到小窗则自动隐藏（不销毁实例）。"""
        with self._popover_lock:
            if self._popover_timer is not None:
                self._popover_timer.cancel()
            timer = threading.Timer(POPOVER_BLUR_HIDE_DELAY, self._hide_popover)
            timer.daemon = True
            self._popover_timer = timer
            timer.start()
        return True

    @envelope
    def notify_tray_focus(self) -> bool:
        with self._popover_lock:
            if self._popover_timer is not None:
                self._popover_timer.cancel()
                self._popover_timer = None
        return True

    def _hide_popover(self) -> None:
        tray = self._windows.tray
        if tray is not None:
            try:
                tray.hide()
                self._windows.popover_visible = False
            except Exception:  # noqa: BLE001
                pass

    @envelope
    def export_backup(self) -> dict:
        """一键导出本地数据库备份（data/backups/vin-mica-<时间戳>.db）。"""
        return self._db.export_backup()

    # ---------- 闹钟 / 音效 / 专注（Phase 8） ----------
    @staticmethod
    def _alarm_dict(row: dict) -> dict:
        return {
            "id": row["id"],
            "title": row["title"],
            "alarm_time": row["alarm_time"],
            "repeat_rule": row["repeat_rule"],
            "repeat_days": row["repeat_days"] or "",
            "sound_id": row["sound_id"],
            "is_enabled": bool(row["is_enabled"]),
            "project_id": row["project_id"],
            "created_at": row["created_at"],
            "last_fired_at": row["last_fired_at"],
        }

    @staticmethod
    def _check_alarm_fields(payload: dict) -> dict:
        if not isinstance(payload, dict):
            raise ValueError("payload 必须是对象")
        cleaned: dict[str, Any] = {}
        if "title" in payload:
            title = str(payload["title"]).strip()
            if not title:
                raise ValueError("闹钟标题不能为空")
            cleaned["title"] = title
        if "alarm_time" in payload:
            time_text = str(payload["alarm_time"]).strip()
            try:
                datetime.strptime(time_text, "%H:%M")
            except ValueError as exc:
                raise ValueError("alarm_time 必须为 HH:MM") from exc
            cleaned["alarm_time"] = time_text
        if "repeat_rule" in payload:
            rule = str(payload["repeat_rule"]).strip().lower()
            if rule not in ("once", "daily", "weekdays", "custom"):
                raise ValueError("repeat_rule 必须是 once/daily/weekdays/custom")
            cleaned["repeat_rule"] = rule
        if "repeat_days" in payload:
            cleaned["repeat_days"] = str(payload["repeat_days"] or "")
        if "sound_id" in payload:
            cleaned["sound_id"] = str(payload["sound_id"] or BUILTIN_SOUNDS[0][0])
        if "project_id" in payload:
            cleaned["project_id"] = int(payload["project_id"]) if payload["project_id"] else None
        return cleaned

    @envelope
    def get_alarms(self) -> list[dict]:
        return [self._alarm_dict(row) for row in self._db.list_alarms()]

    @envelope
    def create_alarm(self, payload: dict) -> dict:
        fields = self._check_alarm_fields(payload)
        if "title" not in fields or "alarm_time" not in fields:
            raise ValueError("title 与 alarm_time 必填")
        alarm_id = self._db.create_alarm(
            title=fields["title"],
            alarm_time=fields["alarm_time"],
            repeat_rule=fields.get("repeat_rule", "once"),
            repeat_days=fields.get("repeat_days", ""),
            sound_id=fields.get("sound_id", BUILTIN_SOUNDS[0][0]),
            project_id=fields.get("project_id"),
        )
        return self._alarm_dict(self._db.get_alarm(alarm_id))

    @envelope
    def update_alarm(self, alarm_id: int, fields: dict) -> dict:
        cleaned = self._check_alarm_fields(fields)
        if not cleaned:
            raise ValueError("没有可更新的字段")
        self._db.update_alarm(int(alarm_id), **cleaned)
        return self._alarm_dict(self._db.get_alarm(int(alarm_id)))

    @envelope
    def delete_alarm(self, alarm_id: int) -> dict:
        alarm_id = int(alarm_id)
        self._db.soft_delete_alarm(alarm_id)  # 软删除红线
        return {"id": alarm_id}

    @envelope
    def toggle_alarm(self, alarm_id: int, enabled: bool) -> dict:
        alarm_id = int(alarm_id)
        self._db.set_alarm_enabled(alarm_id, bool(enabled))
        return {"id": alarm_id, "is_enabled": bool(enabled)}

    @envelope
    def snooze_alarm(self, alarm_id: int) -> dict:
        """稍后提醒 5 分钟。"""
        until = (datetime.now() + timedelta(minutes=5)).strftime("%Y-%m-%d %H:%M:%S")
        self._db.snooze_alarm(int(alarm_id), until)
        return {"next_at": until}

    @envelope
    def dismiss_alarm(self, alarm_id: int) -> dict:
        alarm_id = int(alarm_id)
        self._db.dismiss_alarm(alarm_id)
        return {"id": alarm_id}

    @envelope
    def get_sounds(self) -> list[dict]:
        return list_sounds()

    @envelope
    def upload_sound(self) -> dict | None:
        """原生文件框选择 mp3/wav，复制到 data/alarms/ 并登记为自定义音源。"""
        import shutil

        import webview

        window = self._window()
        paths = window.create_file_dialog(
            dialog_type=webview.OPEN_DIALOG,
            allow_multiple=False,
            file_types=("Audio (*.mp3;*.wav;*.ogg)",),
        )
        if not paths:
            return None
        source = Path(paths[0])
        if source.suffix.lower() not in AUDIO_SUFFIXES:
            raise ValueError("仅支持 mp3 / wav / ogg")
        CUSTOM_SOUNDS_DIR.mkdir(parents=True, exist_ok=True)
        target = CUSTOM_SOUNDS_DIR / source.name
        if source.resolve() != target.resolve():
            shutil.copy2(source, target)
        return {"id": target.name, "name": target.stem, "kind": "custom", "file": target.name}

    @envelope
    def get_focus_state(self) -> dict:
        raw = self._db.get_setting("focus_session", "") or ""
        session: dict[str, Any] = {}
        if raw:
            try:
                session = json.loads(raw)
            except json.JSONDecodeError:
                session = {}
        ends_at = session.get("ends_at") or ""
        remaining = 0
        if ends_at:
            try:
                remaining = max(
                    0,
                    int((datetime.strptime(ends_at, "%Y-%m-%d %H:%M:%S") - datetime.now()).total_seconds()),
                )
            except ValueError:
                remaining = 0
        stats = self._db.focus_stats_today()
        return {
            "active": bool(ends_at) and remaining > 0,
            "ends_at": ends_at or None,
            "remaining": remaining,
            "title": session.get("title", ""),
            **stats,
        }

    @envelope
    def start_focus(self, minutes: int, title: str = "") -> dict:
        minutes = int(minutes)
        if not (5 <= minutes <= 240):
            raise ValueError("专注时长必须在 5 ~ 240 分钟之间")
        started = datetime.now()
        ends = started + timedelta(minutes=minutes)
        self._db.set_setting(
            "focus_session",
            json.dumps(
                {
                    "title": str(title or ""),
                    "minutes": minutes,
                    "started_at": started.strftime("%Y-%m-%d %H:%M:%S"),
                    "ends_at": ends.strftime("%Y-%m-%d %H:%M:%S"),
                },
                ensure_ascii=False,
            ),
        )
        return {"ends_at": ends.strftime("%Y-%m-%d %H:%M:%S")}

    @envelope
    def stop_focus(self) -> dict:
        self._db.set_setting("focus_session", "")
        return self._db.focus_stats_today()

    @envelope
    def quit_app(self) -> bool:
        if self._windows.on_quit is not None:
            threading.Thread(target=self._windows.on_quit, daemon=True).start()
        return True

    # ---------- 自动更新（GitHub Releases 通道 A，docs/update-design.md） ----------
    @envelope
    def check_update(self) -> dict:
        """检查更新（网络失败抛 UpdateError，由前端按自动/手动分流静默或报错）。"""
        return updater.check_update()

    @envelope
    def start_update_download(self) -> dict:
        """后台下载更新包 + SHA256 校验（进度经 get_update_state 轮询）。"""
        return updater.start_download()

    @envelope
    def get_update_state(self) -> dict:
        return updater.get_state()

    @envelope
    def apply_update(self) -> dict:
        """落盘更新脚本并拉起 PowerShell（通道 A）；调用方随后必须退出主程序。"""
        return updater.apply_update()
