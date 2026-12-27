"""VIN-Mica 桌面宿主入口：PyWebView 双窗口（主磁贴 + 托盘小窗）+ 系统托盘（VINLAB 子项目 vin-mica）。

职责（元指令 2 · 主代理核心聚焦）：
  1. 前端静态导出 ``frontend/out`` 的本地回环挂载（零常驻 Node.js 服务，元指令 4.3）；
  2. 主窗口：无边框透明、仅 ``.pywebview-drag-region`` 顶部栏可拖拽，坐标防抖落盘；
  3. 托盘小窗：预创建常驻隐藏，左键唤醒时按托盘图标实位平滑弹出、自动聚焦，
     失焦 300ms 自动隐藏（Phase 1 裁定），实例不销毁保证秒开；
  4. 右键托盘精简菜单；置顶 / 显隐 / 换肤 / 退出 全部经 JsApi 桥接。
"""
from __future__ import annotations

import ctypes
import functools
import json
import threading
import time
from ctypes import wintypes
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pystray
import webview
from PIL import Image, ImageDraw, ImageFont

from api import JsApi, WindowRegistry, sound_file_for, theme_background_color
from paths import BACKEND_RES, RESOURCE_ROOT, USER_ROOT
from database import DATA_DIR, Database
import updater

REPO_ROOT = RESOURCE_ROOT  # 资源根：开发态=仓库根，打包态=_internal（布局一致）
FRONTEND_OUT = REPO_ROOT / "frontend" / "out"
ASSETS_DIR = BACKEND_RES / "assets"

# ---------- 品牌：VIN-Mica（明暗双款图标，运行时随主题热切换） ----------
MAIN_TITLE = "VIN-Mica"
POPOVER_TITLE = "VIN-Mica · Quick Popover"
APP_ICON = ASSETS_DIR / "vin-mica.ico"
APP_ICON_LIGHT = ASSETS_DIR / "vin-mica-light.ico"
TRAY_ICON = ASSETS_DIR / "tray_icon.png"
TRAY_ICON_LIGHT = ASSETS_DIR / "tray_icon_light.png"
SOUNDS_DIR = ASSETS_DIR / "sounds"

APP_VERSION = updater.APP_VERSION  # 版本单一事实源（与 vin.manifest.json / 前端 AboutDialog 同步）
DEFAULT_MAIN_BOUNDS = {"x": 120, "y": 120, "width": 1120, "height": 960}
POPOVER_SIZE = (384, 584)
POPOVER_MARGIN = 12
MAIN_MIN_SIZE = (640, 560)  # 统一最小窗口：不支持超窄窗口（Phase 5 反馈）
ICON_BG = (232, 227, 218, 255)
ICON_INK = (44, 42, 38, 255)
BOUNDS_SAVE_DEBOUNCE = 0.4
TRAY_DOUBLE_CLICK_SEC = 0.32  # 托盘单击开小窗 / 双击开主窗口
TRAY_CLICK_DELAY = 0.26


def log(message: str) -> None:
    """统一日志出口：PyInstaller --noconsole 下 sys.stdout 为 None，print 会抛错。"""
    try:
        print(message)
    except Exception:  # noqa: BLE001
        pass


class _StaticHandler(SimpleHTTPRequestHandler):
    """静态文件服务：仅绑定 127.0.0.1，补全 WOFF2 MIME，静默访问日志。"""

    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        ".woff2": "font/woff2",
        ".woff": "font/woff",
        ".mp3": "audio/mpeg",
        ".wav": "audio/wav",
        ".ogg": "audio/ogg",
    }

    def translate_path(self, path: str) -> str:
        """挂载音效目录：/sounds/<file> → backend/assets/sounds 或 data/alarms。"""
        if path.startswith("/sounds/"):
            name = path.split("/", 2)[-1]
            for base in (SOUNDS_DIR, DATA_DIR / "alarms"):
                candidate = base / name
                if candidate.is_file():
                    return str(candidate)
        return super().translate_path(path)

    def do_GET(self) -> None:
        """/api/health 迷你健康路由（VINLAB 控制台探测 + 侧栏实况信息栏）；其余请求走静态文件。"""
        if self.path.split("?", 1)[0] == "/api/health":
            healthy = FRONTEND_OUT.exists()
            body = json.dumps(
                {
                    "status": "ok" if healthy else "degraded",
                    "app": "vin-mica",
                    "out": healthy,
                    # 实况信息栏「取自接口的真信息」（universal-standards.md §8.2 七条 4）
                    "version": APP_VERSION,
                    "storage": "SQLite",
                },
                ensure_ascii=False,
            ).encode("utf-8")
            self.send_response(200 if healthy else 503)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def log_message(self, fmt: str, *args: object) -> None:  # 元指令 1：静默化
        pass


def _manifest_backend_port() -> int:
    """运行端口以 vin.manifest.json ports.backend 为单一事实源（缺省 8101）。"""
    try:
        manifest = json.loads((REPO_ROOT / "vin.manifest.json").read_text(encoding="utf-8"))
        return int(manifest.get("ports", {}).get("backend") or 8101)
    except (OSError, ValueError, TypeError):
        return 8101


def start_static_server(root: Path, port: int) -> str:
    """本地回环静态服务：优先绑定 vin.manifest.json 分配端口（VINLAB 健康检查依赖）。"""
    handler = functools.partial(_StaticHandler, directory=str(root))
    try:
        server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError:
        log(f"[VIN-Mica] 端口 {port} 被占用，回退随机端口（VINLAB 健康检查将失败，请排查端口冲突）")
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_address[1]}/"


def apply_rounded_corners(title: str) -> None:
    """Win11 DWM 圆角化窗口四角（消除窗体底色露出的渲染白角，元指令 4 观感红线）。"""
    try:
        hwnd = ctypes.windll.user32.FindWindowW(None, title)
        if hwnd:
            preference = ctypes.c_int(2)  # DWMWCP_ROUND
            ctypes.windll.dwmapi.DwmSetWindowAttribute(
                hwnd, 33, ctypes.byref(preference), ctypes.sizeof(preference)
            )
    except Exception:  # noqa: BLE001 - 低版本系统无 DWM 圆角，忽略
        pass


# DWMWA_SYSTEMBACKDROP_TYPE：1 = Mica（主窗），2 = Acrylic（小窗）
DWM_BACKDROP_MICA = 1
DWM_BACKDROP_ACRYLIC = 2


def apply_system_backdrop(title: str, kind: int) -> None:
    """Win11 原生 DWM 云母/亚克力后沿材质（OS 合成，零页面 GPU）。

    配合页面半透明玻璃底色（.glass-root）呈现 Translucent / Liquid / Glass 质感。
    """
    try:
        hwnd = ctypes.windll.user32.FindWindowW(None, title)
        if not hwnd:
            return
        ctypes.windll.dwmapi.DwmSetWindowAttribute(
            hwnd, 38, ctypes.byref(ctypes.c_int(kind)), 4  # DWMWA_SYSTEMBACKDROP_TYPE
        )
        # 把 DWM 玻璃延伸进客户区：页面半透明处即透出系统材质
        margins = wintypes.MARGINS(-1, -1, -1, -1)
        ctypes.windll.dwmapi.DwmExtendFrameIntoClientArea(hwnd, ctypes.byref(margins))
    except Exception:  # noqa: BLE001 - Win10 等无该属性，回退纯页面玻璃
        pass


def set_window_icon(title: str, ico_path: Path) -> None:
    """运行时切换窗口/任务栏图标（WM_SETICON，明暗双款）。"""
    try:
        if not ico_path.exists():
            return
        user32 = ctypes.windll.user32
        hwnd = user32.FindWindowW(None, title)
        if not hwnd:
            return
        for icon_const, px in ((1, 32), (0, 16)):  # ICON_BIG / ICON_SMALL
            handle = user32.LoadImageW(None, str(ico_path), 1, px, px, 0x0010)  # IMAGE_ICON | LR_LOADFROMFILE
            if handle:
                user32.SendMessageW(hwnd, 0x0080, icon_const, handle)  # WM_SETICON
    except Exception:  # noqa: BLE001
        pass


def apply_window_icons(mode: str, tray: "pystray.Icon | None" = None) -> None:
    """明暗双款图标热更新：托盘 + 主窗口 + 小窗（任务栏）。"""
    ico = APP_ICON_LIGHT if mode == "light" else APP_ICON
    set_window_icon(MAIN_TITLE, ico)
    set_window_icon(POPOVER_TITLE, ico)
    if tray is not None:
        try:
            tray.icon = build_icon(64, mode)
        except Exception:  # noqa: BLE001
            pass


def build_icon(size: int = 64, mode: str = "dark") -> Image.Image:
    """托盘图标：按明暗模式加载层叠云母石高清图（scripts/generate_icon.py 产出）。"""
    icon_path = TRAY_ICON_LIGHT if mode == "light" else TRAY_ICON
    if icon_path.exists():
        return Image.open(icon_path).convert("RGBA").resize((size, size), Image.LANCZOS)
    # 兜底：程序化生成（资源缺失时仍可用）
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle((2, 2, size - 2, size - 2), radius=size // 5, fill=ICON_BG)
    try:
        font = ImageFont.truetype("arialbd.ttf", int(size * 0.52))
        draw.text((size / 2, size / 2), "N", fill=ICON_INK, font=font, anchor="mm")
    except OSError:
        draw.text((int(size * 0.38), int(size * 0.26)), "N", fill=ICON_INK)
    return img


# ---------- 托盘定位（任务栏通知区域实位，逻辑像素） ----------
def _dpi_scale() -> float:
    try:
        return (ctypes.windll.user32.GetDpiForSystem() or 96) / 96
    except Exception:  # noqa: BLE001
        return 1.0


def tray_anchor() -> tuple[int, int]:
    """返回任务栏托盘图标区右下角坐标；失败时回退到主屏工作区右下角。"""
    scale = _dpi_scale()
    try:
        user32 = ctypes.windll.user32
        shell_tray = user32.FindWindowW("Shell_TrayWnd", None)
        notify = user32.FindWindowExW(shell_tray, 0, "TrayNotifyWnd", None)
        pager = user32.FindWindowExW(notify, 0, "SysPager", None)
        toolbar = user32.FindWindowExW(pager, 0, "ToolbarWindow32", 0) or user32.FindWindowExW(
            notify, 0, "ToolbarWindow32", 0
        )
        if toolbar:
            rect = wintypes.RECT()
            if user32.GetWindowRect(toolbar, ctypes.byref(rect)):
                return int(rect.right / scale), int(rect.bottom / scale)
    except Exception:  # noqa: BLE001
        pass

    try:
        work = wintypes.RECT()
        ctypes.windll.user32.SystemParametersInfoW(48, 0, ctypes.byref(work), 0)  # SPI_GETWORKAREA
        return int(work.right / scale), int(work.bottom / scale)
    except Exception:  # noqa: BLE001
        return 1400, 860


def popover_position(width: int, height: int) -> tuple[int, int]:
    """在托盘正上方弹出（左对齐图标区右缘，带边距），并夹在工作区内。"""
    anchor_x, anchor_y = tray_anchor()
    x = max(8, anchor_x - width - POPOVER_MARGIN)
    y = max(8, anchor_y - height - POPOVER_MARGIN)
    return x, y


class BoundsKeeper:
    """主窗口坐标落盘：moved/resized 高频触发 → 防抖 400ms 写一次 app_settings。"""

    def __init__(self, db: Database, window_provider) -> None:
        self._db = db
        self._window_provider = window_provider
        self._lock = threading.Lock()
        self._timer: threading.Timer | None = None

    def request_save(self) -> None:
        with self._lock:
            if self._timer is not None:
                self._timer.cancel()
            self._timer = threading.Timer(BOUNDS_SAVE_DEBOUNCE, self._flush)
            self._timer.daemon = True
            self._timer.start()

    def _flush(self) -> None:
        window = self._window_provider()
        if window is None:
            return
        try:
            bounds = {
                "x": window.x,
                "y": window.y,
                "width": window.width,
                "height": window.height,
            }
            self._db.set_setting("window_main_bounds", json.dumps(bounds, ensure_ascii=False))
        except Exception:  # noqa: BLE001
            pass


def start_alarm_scheduler(db: Database, registry: WindowRegistry, tray_provider) -> None:
    """轻量守护线程：每 5 秒轮询到期闹钟 / 专注结束（防同一分钟重复触发）。"""

    def fire_alarm(alarm: dict) -> None:
        payload = {
            "id": alarm["id"],
            "title": alarm["title"],
            "sound_file": sound_file_for(alarm["sound_id"]),
            "fired_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
        tray = tray_provider()
        if tray is not None:
            try:
                tray.notify(alarm["title"], "VIN-Mica · 闹钟")  # Windows 系统通知
            except Exception:  # noqa: BLE001
                pass
        if registry.main is not None:
            try:
                registry.main.show()
                registry.main.restore()
                registry.main_visible = True
            except Exception:  # noqa: BLE001
                pass
        registry.broadcast(
            "window.__vinmicaAlarmFired && window.__vinmicaAlarmFired("
            + json.dumps(payload, ensure_ascii=False)
            + ")"
        )

    def fire_focus_end(session: dict) -> None:
        payload = {"sound_file": "soft-marimba.wav", "title": session.get("title", "")}
        tray = tray_provider()
        if tray is not None:
            try:
                tray.notify("专注结束，起来活动一下", "VIN-Mica · Focus")
            except Exception:  # noqa: BLE001
                pass
        registry.broadcast(
            "window.__vinmicaFocusEnded && window.__vinmicaFocusEnded("
            + json.dumps(payload, ensure_ascii=False)
            + ")"
        )

    def tick() -> None:
        now = datetime.now()
        now_iso = now.strftime("%Y-%m-%d %H:%M:%S")
        minute_iso = now_iso[:16]

        for alarm in db.fetch_due_alarms(now_iso, now.strftime("%H:%M"), now.isoweekday()):
            db.mark_alarm_fired(
                alarm["id"], minute_iso, disable_once=alarm["repeat_rule"] == "once"
            )
            fire_alarm(alarm)

        raw = db.get_setting("focus_session", "") or ""
        if raw:
            try:
                session = json.loads(raw)
            except json.JSONDecodeError:
                session = {}
            ends_at = session.get("ends_at") or ""
            if ends_at and ends_at <= now_iso:
                db.set_setting("focus_session", "")
                db.record_focus_session(
                    str(session.get("title", "")),
                    int(session.get("minutes", 0)),
                    str(session.get("started_at", minute_iso)),
                )
                fire_focus_end(session)

    def loop() -> None:
        while True:
            try:
                tick()
            except Exception:  # noqa: BLE001 - 守护线程绝不退出
                pass
            time.sleep(5)

    threading.Thread(target=loop, daemon=True).start()


def main() -> None:
    db = Database()
    db.initialize()

    # 仅精确命中的拖拽区元素才拖动窗口，避免顶部栏按钮被误触发（元指令 2）
    webview.settings["DRAG_REGION_SELECTOR"] = ".pywebview-drag-region"
    webview.settings["DRAG_REGION_DIRECT_TARGET_ONLY"] = True

    server_url = start_static_server(FRONTEND_OUT, _manifest_backend_port())
    if FRONTEND_OUT.exists():
        base_url = server_url
    else:
        base_url = "about:blank"
        log(
            f"[VIN-Mica] 未找到前端静态导出目录：{FRONTEND_OUT}\n"
            "           请先执行：cd frontend && npm install && npm run build"
        )

    try:
        bounds = json.loads(db.get_setting("window_main_bounds") or "{}")
    except json.JSONDecodeError:
        bounds = {}
    bounds = {**DEFAULT_MAIN_BOUNDS, **bounds}

    # 明暗双款图标：启动按当前主题绑定，切换时热更新
    theme_mode = db.get_setting("theme_mode", db.get_setting("theme", "dark")) or "dark"
    startup_icon = APP_ICON_LIGHT if theme_mode == "light" else APP_ICON

    registry = WindowRegistry()
    js_api = JsApi(db, registry)
    keeper = BoundsKeeper(db, lambda: registry.main)

    # ---------- 主窗口（桌面贴纸磁贴） ----------
    window = webview.create_window(
        MAIN_TITLE,
        base_url,
        js_api=js_api,
        x=int(bounds["x"]),
        y=int(bounds["y"]),
        width=int(bounds["width"]),
        height=int(bounds["height"]),
        min_size=MAIN_MIN_SIZE,
        frameless=True,
        easy_drag=False,
        transparent=False,
        background_color=theme_background_color(db),
        on_top=(db.get_setting("always_on_top", "0") == "1"),
    )
    registry.main = window

    # ---------- 托盘唤醒模态小窗（预创建常驻隐藏，秒开） ----------
    popover = webview.create_window(
        POPOVER_TITLE,
        f"{base_url}tray/" if base_url != "about:blank" else "about:blank",
        js_api=js_api,
        width=POPOVER_SIZE[0],
        height=POPOVER_SIZE[1],
        min_size=POPOVER_SIZE,
        frameless=True,
        easy_drag=False,
        transparent=False,
        background_color=theme_background_color(db),
        resizable=False,
        hidden=True,
        on_top=True,
        focus=False,
    )
    registry.tray = popover

    def on_main_shown() -> None:
        apply_rounded_corners(MAIN_TITLE)
        apply_system_backdrop(MAIN_TITLE, DWM_BACKDROP_MICA)  # Mica：主窗玻璃后沿
        apply_window_icons(theme_mode, None)

    def on_popover_shown() -> None:
        apply_rounded_corners(POPOVER_TITLE)
        apply_system_backdrop(POPOVER_TITLE, DWM_BACKDROP_ACRYLIC)  # Acrylic：小窗
        apply_window_icons(theme_mode, None)

    window.events.shown += on_main_shown
    popover.events.shown += on_popover_shown

    window.events.moved += keeper.request_save
    window.events.resized += keeper.request_save

    def show_popover() -> None:
        x, y = popover_position(*POPOVER_SIZE)
        popover.move(x, y)
        popover.show()
        registry.popover_visible = True
        popover.evaluate_js("window.__vinmicaPopoverShown && window.__vinmicaPopoverShown()")

    def toggle_popover() -> None:
        if registry.popover_visible:
            popover.hide()
            registry.popover_visible = False
        else:
            show_popover()

    tray_click = {"last": 0.0, "timer": None}

    def on_tray_click(icon: pystray.Icon | None = None, item: pystray.MenuItem | None = None) -> None:
        """托盘左键：单击切换快捷小窗；双击直接打开主窗口（Phase 5 反馈）。"""
        now = time.monotonic()
        if now - tray_click["last"] < TRAY_DOUBLE_CLICK_SEC:
            if tray_click["timer"] is not None:
                tray_click["timer"].cancel()
                tray_click["timer"] = None
            tray_click["last"] = 0.0
            on_show_main()
            return
        tray_click["last"] = now
        timer = threading.Timer(TRAY_CLICK_DELAY, toggle_popover)
        timer.daemon = True
        tray_click["timer"] = timer
        timer.start()

    def on_show_main(icon: pystray.Icon | None = None, item: pystray.MenuItem | None = None) -> None:
        window.show()
        window.restore()
        registry.main_visible = True

    def quit_app() -> None:
        keeper.request_save()
        try:
            tray.stop()
        except Exception:  # noqa: BLE001
            pass
        for target in (popover, window):
            try:
                target.destroy()
            except Exception:  # noqa: BLE001
                pass

    registry.on_quit = quit_app

    tray = pystray.Icon(
        "vin-mica",
        build_icon(64, theme_mode),
        "VIN-Mica",
        menu=pystray.Menu(
            pystray.MenuItem("快捷小窗", on_tray_click, default=True),  # 单击小窗 / 双击主窗口
            pystray.MenuItem("显示主窗口", on_show_main),
            pystray.MenuItem("退出 VIN-Mica", lambda icon, item: quit_app()),
        ),
    )
    threading.Thread(target=tray.run, daemon=True).start()
    # 明暗切换 → 托盘/任务栏图标热更新（决议：明暗双款 Logo）
    registry.on_theme_change = lambda mode: apply_window_icons(mode, tray)

    # 闹钟 / 专注守护线程（5 秒轮询）
    start_alarm_scheduler(db, registry, lambda: tray)

    webview.start(icon=str(startup_icon) if startup_icon.exists() else None)
    keeper.request_save()
    tray.stop()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001 窗口模式兜底：落盘崩溃日志 + 系统错误框
        import traceback

        crash_log = USER_ROOT / "data" / "vin-mica-crash.log"
        try:
            crash_log.parent.mkdir(parents=True, exist_ok=True)
            crash_log.write_text(traceback.format_exc(), encoding="utf-8")
        except Exception:  # noqa: BLE001
            pass
        try:
            ctypes.windll.user32.MessageBoxW(
                0, f"VIN-Mica 启动失败：{exc}\n\n详见 {crash_log}", "VIN-Mica", 0x10
            )
        except Exception:  # noqa: BLE001
            pass
        raise
