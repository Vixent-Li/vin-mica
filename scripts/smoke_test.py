#!/usr/bin/env python3
"""vin-mica 业务冒烟回归（临时库运行，零用户数据接触）。

覆盖（对齐 docs/开发进程.md §7 回归清单中可自动化的部分）：
  项目/子步骤 CRUD · 软删除与回收恢复 · 跨日结转与撤销 · 检索与最近灵感 ·
  日历色块统计 · 闹钟（重复规则/同分钟防重/一次停用/稍后提醒/启停）· 专注统计 ·
  设置读写（含 locale 默认 zh-CN）· 备份导出 · JsApi 统一信封 {ok,data?,error?}

用法：python scripts/smoke_test.py        （退出码 0 = 全部通过）
"""
from __future__ import annotations

import shutil
import sys
import tempfile
from datetime import date, datetime, timedelta
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "backend"))  # 数据层在 backend/ 目录下

from api import JsApi, WindowRegistry  # noqa: E402
from database import Database  # noqa: E402

RESULTS: list[tuple[str, bool, str]] = []


def check(name: str, cond: bool, detail: str = "") -> None:
    RESULTS.append((name, bool(cond), detail))
    print(f"  [{'PASS' if cond else 'FAIL'}] {name}" + (f"  -- {detail}" if detail and not cond else ""))


def main() -> int:
    tmp = Path(tempfile.mkdtemp(prefix="vinmica-smoke-"))
    try:
        db = Database(tmp / "smoke.db")
        db.initialize()

        today = date.today()
        t = today.isoformat()
        yesterday = (today - timedelta(days=1)).isoformat()

        # ---------- 项目 / 子步骤 ----------
        pid = db.create_project(target_date=yesterday, title="买牛奶", category_tag="日常", memo_markdown="- 全脂\n- 咖啡豆")
        check("create_project 返回 id", isinstance(pid, int) and pid > 0)
        sid = db.add_step(pid, "洗衣服")
        check("add_step 返回 id", isinstance(sid, int) and sid > 0)
        db.update_step(sid, is_done=True)
        steps = db.list_steps(pid)
        check("update_step 勾选生效", steps and steps[0]["is_done"] == 1)
        db.update_step(sid, content="洗衣服+晾晒")
        check("update_step 改文案", db.list_steps(pid)[0]["content"] == "洗衣服+晾晒")
        db.soft_delete_step(sid)
        check("软删除步骤（列表消失）", db.list_steps(pid) == [])
        check("软删除步骤（含删可见）", len(db.list_steps(pid, include_deleted=True)) == 1)
        db.restore_step(sid)
        check("恢复步骤", len(db.list_steps(pid)) == 1)

        db.update_project(pid, title="买牛奶和面包")
        check("update_project", db.get_project(pid)["title"] == "买牛奶和面包")
        try:
            db.update_project(pid, bad_field=1)  # type: ignore[call-arg]
            check("update_project 拒绝未知字段", False)
        except ValueError:
            check("update_project 拒绝未知字段", True)
        db.set_project_completed(pid, True)
        check("set_project_completed", db.get_project(pid)["is_completed"] == 1)
        db.set_project_completed(pid, False)

        # ---------- 跨日结转 / 撤销 ----------
        moved = db.rollover_unfinished_to(t)
        row = db.get_project(pid)
        check("结转移动到今日", row["target_date"] == t, f"target_date={row['target_date']}")
        check("结转记录来源日期", row["rollover_origin_date"] == yesterday, str(row["rollover_origin_date"]))
        check("结转计数 +1", row["rollover_count"] == 1, str(row["rollover_count"]))
        check("结转返回清单", any(item["id"] == pid for item in moved) if moved else False)
        origin = db.undo_rollover(pid)
        row = db.get_project(pid)
        check("撤销结转回到昨日", origin == yesterday and row["target_date"] == yesterday)

        # 回归：手动改期即离开结转态（清标记，防"撤销"跳错日期）
        db.rollover_unfinished_to(t)
        db.update_project(pid, target_date=t)
        row = db.get_project(pid)
        check("手动改期清结转标记", row["rollover_origin_date"] is None and row["rollover_count"] == 0)

        # ---------- 检索 / 最近灵感 / 日历色块 ----------
        hits = db.search_projects("牛奶")
        check("检索标题命中", any(h.get("project_id") == pid for h in hits))
        db.update_project(pid, title="Meeting Notes")
        hits = db.search_projects("meeting")
        check("检索大小写不敏感命中标题", any(h.get("match_field") == "title" for h in hits))
        db.update_project(pid, title="买牛奶和面包")
        hits = db.search_projects("咖啡")
        check("检索备注命中", any(h.get("project_id") == pid for h in hits))
        hits = db.search_projects("晾晒")
        check("检索步骤命中", any(h.get("project_id") == pid for h in hits))
        memos = db.list_recent_memos(4)
        check("最近灵感含备注项目", any(m.get("project_id", m.get("id")) == pid for m in memos))
        marks = db.count_open_by_date((today - timedelta(days=7)).isoformat(), (today + timedelta(days=7)).isoformat())
        check("日历色块统计", isinstance(marks, dict))

        # ---------- 软删除 / 回收站 / 恢复 ----------
        db.soft_delete_project(pid)
        check("软删除项目（查询隐藏）", db.get_project(pid) is None)
        trash = db.list_trash()
        trashed = trash if isinstance(trash, list) else trash.get("projects", [])
        check("回收站可见", any(item["id"] == pid for item in trashed))
        db.restore_project(pid)
        check("恢复项目", db.get_project(pid) is not None)

        # 回归：步骤不得恢复进已删除项目
        db.soft_delete_project(pid)
        try:
            db.restore_step(sid)
            check("恢复步骤拒绝对已删项目", False)
        except ValueError:
            check("恢复步骤拒绝对已删项目", True)
        db.restore_project(pid)

        # ---------- 闹钟：重复规则 / 同分钟防重 / 一次停用 / 稍后提醒 ----------
        now_iso = f"{t} 07:30:05"
        minute_iso = now_iso[:16]
        a_daily = db.create_alarm(title="晨间", alarm_time="07:30", repeat_rule="daily")
        due = db.fetch_due_alarms(now_iso, "07:30", today.isoweekday())
        check("daily 到点触发", any(a["id"] == a_daily for a in due))
        db.mark_alarm_fired(a_daily, minute_iso)
        due = db.fetch_due_alarms(f"{t} 07:30:59", "07:30", today.isoweekday())
        check("同分钟防重", not any(a["id"] == a_daily for a in due))

        a_once = db.create_alarm(title="一次性", alarm_time="08:00", repeat_rule="once")
        due = db.fetch_due_alarms(f"{t} 08:00:01", "08:00", today.isoweekday())
        check("once 到点触发", any(a["id"] == a_once for a in due))
        db.mark_alarm_fired(a_once, f"{t} 08:00", disable_once=True)
        due = db.fetch_due_alarms(f"{t} 08:00:30", "08:00", today.isoweekday())
        check("once 自动停用", not any(a["id"] == a_once for a in due))

        a_week = db.create_alarm(title="工作日", alarm_time="09:00", repeat_rule="weekdays")
        due_sat = db.fetch_due_alarms(f"{t} 09:00:01", "09:00", 6)
        due_wed = db.fetch_due_alarms(f"{t} 09:00:01", "09:00", 3)
        check("weekdays 周六不响 / 周三响", not any(a["id"] == a_week for a in due_sat) and any(a["id"] == a_week for a in due_wed))

        a_custom = db.create_alarm(title="自定义", alarm_time="10:00", repeat_rule="custom", repeat_days="1,3,5")
        due_wed = db.fetch_due_alarms(f"{t} 10:00:01", "10:00", 3)
        due_tue = db.fetch_due_alarms(f"{t} 10:00:01", "10:00", 2)
        check("custom 命中/未命中", any(a["id"] == a_custom for a in due_wed) and not any(a["id"] == a_custom for a in due_tue))

        db.snooze_alarm(a_daily, f"{t} 07:35:00")
        due = db.fetch_due_alarms(f"{t} 07:34:59", "07:34", today.isoweekday())
        check("稍后提醒未到不响", not any(a["id"] == a_daily for a in due))
        due = db.fetch_due_alarms(f"{t} 07:35:01", "07:35", today.isoweekday())
        check("稍后提醒到点独立通道", any(a["id"] == a_daily for a in due))
        db.mark_alarm_fired(a_daily, f"{t} 07:35")
        check("触发后清稍后标记", db.get_alarm(a_daily)["snoozed_until"] is None)

        db.set_alarm_enabled(a_custom, False)
        due = db.fetch_due_alarms(f"{t} 10:00:01", "10:00", 3)
        check("停用后不响", not any(a["id"] == a_custom for a in due))
        db.soft_delete_alarm(a_week)
        check("软删除闹钟", db.get_alarm(a_week) is None)

        # ---------- 专注 ----------
        db.record_focus_session("深度工作", 25, f"{t} 09:00:00")
        stats = db.focus_stats_today()
        check("专注今日统计", stats["sessions_today"] >= 1 and stats["minutes_today"] >= 25, str(stats))

        # ---------- 设置 / 备份 ----------
        db.set_setting("smoke_key", "42")
        check("设置读写", db.get_setting("smoke_key") == "42")
        info = db.export_backup(tmp / "backups")
        backup_path = Path(str(info.get("path", "")))
        check("备份导出落盘", backup_path.exists(), str(info))

        # ---------- JsApi 统一信封 ----------
        api = JsApi(db, WindowRegistry())
        r = api.get_app_state()
        check("信封结构 {ok,data}", r.get("ok") is True and isinstance(r.get("data"), dict))
        check("locale 默认 zh-CN", r["data"].get("locale") == "zh-CN", str(r["data"].get("locale")))
        api.update_setting("locale", "en-US")
        check("locale 写读一致", api.get_app_state()["data"].get("locale") == "en-US")
        api.update_setting("locale", "zh-CN")
        r = api.create_project({"target_date": t, "title": "API 项目", "category_tag": "日常", "accent_color": "#8A9AA2", "memo_markdown": ""})
        check("JsApi create_project", r.get("ok") is True, str(r))
        r = api.get_projects_by_date(t)
        titles = [p.get("title") for p in (r.get("data") or [])]
        check("JsApi get_projects_by_date", "API 项目" in titles, str(titles))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    failed = [name for name, ok, _ in RESULTS if not ok]
    print(f"\n冒烟结果：{len(RESULTS) - len(failed)}/{len(RESULTS)} 通过")
    if failed:
        print("失败项：" + "; ".join(failed))
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
