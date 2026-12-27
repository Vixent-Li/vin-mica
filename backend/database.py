"""VIN-Mica 本地数据层：SQLite 连接 / 事务与三层数据模型的持久化契约。

- 表结构契约见 ``backend/schema.sql``；
- 数据安全（元指令 4.4）：禁止硬删除，统一走软删除 ``deleted_at`` 并支持回收恢复；
- 所有写操作走 ``transaction()``（BEGIN IMMEDIATE）保证原子性。
"""
from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path

from paths import BACKEND_RES, USER_ROOT
from typing import Any, Iterator

DATA_DIR = USER_ROOT / "data"  # 用户数据（db/backups/alarms）；打包态位于 exe 同级
DB_NAME = "vin-mica.db"
LEGACY_DB_NAME = "notey.db"  # 品牌更名前的旧库（首次启动自动平滑迁移）
DB_PATH = DATA_DIR / DB_NAME
SCHEMA_PATH = BACKEND_RES / "schema.sql"  # 资源；打包态位于 _internal/backend/

# 允许被 update_project() 修改的白名单字段
_PROJECT_FIELDS = {
    "target_date",
    "title",
    "category_tag",
    "accent_color",
    "memo_markdown",
    "is_completed",
    "sort_order",
}


def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def _snippet(text: str, keyword: str, width: int = 42) -> str:
    """截取关键词附近的片段，便于检索结果展示。"""
    compact = " ".join(str(text or "").split())
    index = compact.find(keyword)
    if index < 0:
        return compact[:width]
    start = max(0, index - width // 3)
    return ("…" if start > 0 else "") + compact[start : start + width] + ("…" if start + width < len(compact) else "")


def _as_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(row) for row in rows]


def migrate_legacy_db() -> Path:
    """品牌更名迁移：notey.db（含 -wal/-shm/-journal）→ vin-mica.db，保留全部数据。

    幂等：目标库已存在或旧库不存在时直接返回目标路径。
    """
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    target = DATA_DIR / DB_NAME
    legacy = DATA_DIR / LEGACY_DB_NAME
    if legacy.exists() and not target.exists():
        legacy.rename(target)
        for suffix in ("-wal", "-shm", "-journal"):
            side = DATA_DIR / f"{LEGACY_DB_NAME}{suffix}"
            if side.exists():
                side.rename(DATA_DIR / f"{DB_NAME}{suffix}")
    return target


class Database:
    """单文件 SQLite 数据访问层（线程安全由调用方按连接粒度保证）。"""

    def __init__(self, db_path: Path | str | None = None) -> None:
        if db_path is None:
            db_path = migrate_legacy_db()
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)

    # ---------- 连接与事务 ----------
    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA journal_mode = WAL")
        conn.execute("PRAGMA synchronous = NORMAL")
        conn.execute("PRAGMA busy_timeout = 5000")
        return conn

    def initialize(self) -> None:
        """执行 schema.sql（幂等）：建表、索引、触发器与默认设置种子；随后做轻量列迁移。"""
        conn = self.connect()
        try:
            conn.executescript(SCHEMA_PATH.read_text(encoding="utf-8"))
            self._migrate(conn)
            conn.commit()
        finally:
            conn.close()

    @staticmethod
    def _migrate(conn: sqlite3.Connection) -> None:
        """为既有库补齐新增列（Phase 2：顺延记录）。"""
        columns = {row[1] for row in conn.execute("PRAGMA table_info(projects)")}
        if "rollover_origin_date" not in columns:
            conn.execute("ALTER TABLE projects ADD COLUMN rollover_origin_date TEXT")
        if "rollover_count" not in columns:
            conn.execute(
                "ALTER TABLE projects ADD COLUMN rollover_count INTEGER NOT NULL DEFAULT 0"
            )

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        conn = self.connect()
        try:
            conn.execute("BEGIN IMMEDIATE")
            yield conn
            conn.commit()
        except BaseException:
            conn.rollback()
            raise
        finally:
            conn.close()

    # ---------- app_settings ----------
    def get_setting(self, key: str, default: str | None = None) -> str | None:
        conn = self.connect()
        try:
            row = conn.execute(
                "SELECT value FROM app_settings WHERE key = ?", (key,)
            ).fetchone()
            return row["value"] if row else default
        finally:
            conn.close()

    def set_setting(self, key: str, value: str) -> None:
        with self.transaction() as conn:
            conn.execute(
                "INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?) "
                "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                (key, value, _now()),
            )

    def get_all_settings(self) -> dict[str, str]:
        conn = self.connect()
        try:
            rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
            return {row["key"]: row["value"] for row in rows}
        finally:
            conn.close()

    # ---------- projects ----------
    def create_project(
        self,
        *,
        target_date: str,
        title: str,
        category_tag: str = "日常",
        accent_color: str = "#8A9A8B",
        memo_markdown: str = "",
        sort_order: int | None = None,
    ) -> int:
        with self.transaction() as conn:
            if sort_order is None:
                sort_order = conn.execute(
                    "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM projects "
                    "WHERE target_date = ? AND deleted_at IS NULL",
                    (target_date,),
                ).fetchone()[0]
            cur = conn.execute(
                "INSERT INTO projects "
                "(target_date, title, category_tag, accent_color, memo_markdown, sort_order) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (target_date, title, category_tag, accent_color, memo_markdown, sort_order),
            )
            return int(cur.lastrowid)

    def update_project(self, project_id: int, **fields: Any) -> None:
        unknown = set(fields) - _PROJECT_FIELDS
        if unknown:
            raise ValueError(f"不允许更新的字段: {sorted(unknown)}")
        if not fields:
            return
        assignments = ", ".join(f"{name} = ?" for name in fields)
        args: list[Any] = list(fields.values())
        if "target_date" in fields:
            # 手动改期即离开顺延态：清除顺延标记，防止"撤销顺延"跳回旧日期
            assignments += ", rollover_origin_date = NULL, rollover_count = 0"
        with self.transaction() as conn:
            conn.execute(
                f"UPDATE projects SET {assignments}, updated_at = ? "
                "WHERE id = ? AND deleted_at IS NULL",
                (*args, _now(), project_id),
            )

    def set_project_completed(self, project_id: int, done: bool) -> None:
        self.update_project(project_id, is_completed=1 if done else 0)

    def soft_delete_project(self, project_id: int) -> None:
        """软删除（回收站）：保留全部内容，可 restore_project() 恢复。"""
        with self.transaction() as conn:
            conn.execute(
                "UPDATE projects SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL",
                (_now(), project_id),
            )

    def restore_project(self, project_id: int) -> None:
        with self.transaction() as conn:
            conn.execute(
                "UPDATE projects SET deleted_at = NULL WHERE id = ?", (project_id,)
            )

    def get_project(self, project_id: int, *, include_deleted: bool = False) -> dict[str, Any] | None:
        sql = "SELECT * FROM projects WHERE id = ?"
        if not include_deleted:
            sql += " AND deleted_at IS NULL"
        conn = self.connect()
        try:
            row = conn.execute(sql, (project_id,)).fetchone()
            return dict(row) if row else None
        finally:
            conn.close()

    def list_projects(
        self,
        *,
        target_date: str | None = None,
        start: str | None = None,
        end: str | None = None,
        include_completed: bool = True,
    ) -> list[dict[str, Any]]:
        sql = "SELECT * FROM projects WHERE deleted_at IS NULL"
        args: list[Any] = []
        if target_date is not None:
            sql += " AND target_date = ?"
            args.append(target_date)
        if start is not None:
            sql += " AND target_date >= ?"
            args.append(start)
        if end is not None:
            sql += " AND target_date <= ?"
            args.append(end)
        if not include_completed:
            sql += " AND is_completed = 0"
        sql += " ORDER BY target_date, sort_order, id"
        conn = self.connect()
        try:
            return _as_dicts(conn.execute(sql, args).fetchall())
        finally:
            conn.close()

    def list_trash(self) -> list[dict[str, Any]]:
        """回收站：已软删除的项目（含子步骤数），按删除时间倒序。"""
        conn = self.connect()
        try:
            rows = conn.execute(
                "SELECT p.*, (SELECT COUNT(*) FROM project_steps s "
                "             WHERE s.project_id = p.id AND s.deleted_at IS NULL) AS step_count "
                "FROM projects p WHERE p.deleted_at IS NOT NULL "
                "ORDER BY p.deleted_at DESC"
            ).fetchall()
            return _as_dicts(rows)
        finally:
            conn.close()

    # ---------- 跨日顺延（元指令 2 · SQLite 事务与结转逻辑） ----------
    def rollover_unfinished_to(self, target_date: str) -> list[dict[str, Any]]:
        """自动顺延：把早于 target_date 的未完成项目结转到 target_date。

        记录 rollover_origin_date（首次顺延前的原始日期）与累计 rollover_count，
        供前端展示「顺延自 X 天前」角标，并支持 undo_rollover() 一键撤销。
        """
        with self.transaction() as conn:
            moved = _as_dicts(
                conn.execute(
                    "SELECT id, title, target_date FROM projects "
                    "WHERE deleted_at IS NULL AND is_completed = 0 AND target_date < ?",
                    (target_date,),
                ).fetchall()
            )
            if moved:
                # 右侧 target_date 为 UPDATE 前的旧值：首次顺延时记为原始日期
                conn.execute(
                    "UPDATE projects SET target_date = ?, "
                    "rollover_origin_date = COALESCE(rollover_origin_date, target_date), "
                    "rollover_count = rollover_count + 1, updated_at = ? "
                    "WHERE deleted_at IS NULL AND is_completed = 0 AND target_date < ?",
                    (target_date, _now(), target_date),
                )
            return moved

    def undo_rollover(self, project_id: int) -> str | None:
        """撤销顺延：回到首次顺延前的原始日期并清零顺延标记；返回原始日期。"""
        with self.transaction() as conn:
            row = conn.execute(
                "SELECT rollover_origin_date FROM projects "
                "WHERE id = ? AND deleted_at IS NULL",
                (project_id,),
            ).fetchone()
            if row is None or not row["rollover_origin_date"]:
                return None
            origin = row["rollover_origin_date"]
            conn.execute(
                "UPDATE projects SET target_date = ?, rollover_origin_date = NULL, "
                "rollover_count = 0, updated_at = ? WHERE id = ?",
                (origin, _now(), project_id),
            )
            return origin

    def get_projects_with_steps(self, target_date: str) -> list[dict[str, Any]]:
        """指定日期的项目卡片（嵌套各自未删除的 steps）。"""
        projects = self.list_projects(target_date=target_date)
        conn = self.connect()
        try:
            for project in projects:
                project["steps"] = _as_dicts(
                    conn.execute(
                        "SELECT * FROM project_steps "
                        "WHERE project_id = ? AND deleted_at IS NULL "
                        "ORDER BY sort_order, id",
                        (project["id"],),
                    ).fetchall()
                )
        finally:
            conn.close()
        return projects

    def count_open_by_date(self, start: str, end: str) -> dict[str, dict[str, Any]]:
        """日历待办标记：区间内每日未完成项目数 + 分类标签（用于色块标记）。"""
        conn = self.connect()
        try:
            rows = conn.execute(
                "SELECT target_date, category_tag, COUNT(*) AS n FROM projects "
                "WHERE deleted_at IS NULL AND is_completed = 0 "
                "AND target_date BETWEEN ? AND ? "
                "GROUP BY target_date, category_tag ORDER BY target_date",
                (start, end),
            ).fetchall()
            marks: dict[str, dict[str, Any]] = {}
            for row in rows:
                entry = marks.setdefault(
                    row["target_date"], {"count": 0, "categories": []}
                )
                entry["count"] += int(row["n"])
                if row["category_tag"] not in entry["categories"]:
                    entry["categories"].append(row["category_tag"])
            return marks
        finally:
            conn.close()

    def search_projects(self, query: str, limit: int = 30) -> list[dict[str, Any]]:
        """全局检索（跨日期）：标题 / memo_markdown / 子步骤内容，返回命中片段。"""
        keyword = query.strip()
        if not keyword:
            return []
        like = f"%{keyword}%"
        conn = self.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM projects WHERE deleted_at IS NULL "
                "AND (title LIKE ? OR memo_markdown LIKE ? OR EXISTS ("
                "     SELECT 1 FROM project_steps s WHERE s.project_id = projects.id "
                "       AND s.deleted_at IS NULL AND s.content LIKE ?)) "
                "ORDER BY target_date DESC, sort_order, id LIMIT ?",
                (like, like, like, int(limit)),
            ).fetchall()
            results: list[dict[str, Any]] = []
            for row in rows:
                item = {
                    "project_id": row["id"],
                    "target_date": row["target_date"],
                    "title": row["title"],
                    "category_tag": row["category_tag"],
                    "match_field": "title",
                    "match_text": _snippet(row["title"], keyword),
                }
                if keyword.lower() not in str(row["title"]).lower():
                    step = conn.execute(
                        "SELECT content FROM project_steps "
                        "WHERE project_id = ? AND deleted_at IS NULL AND content LIKE ? "
                        "ORDER BY sort_order, id LIMIT 1",
                        (row["id"], like),
                    ).fetchone()
                    if step is not None:
                        item["match_field"] = "step"
                        item["match_text"] = _snippet(step["content"], keyword)
                    else:
                        item["match_field"] = "memo"
                        item["match_text"] = _snippet(row["memo_markdown"], keyword)
                results.append(item)
            return results
        finally:
            conn.close()

    def list_trash_steps(self, limit: int = 30) -> list[dict[str, Any]]:
        """回收站：近期被软删除的子步骤（含所属项目标题）。"""
        conn = self.connect()
        try:
            rows = conn.execute(
                "SELECT s.id, s.project_id, s.content, s.created_at, s.deleted_at, "
                "       p.title AS project_title, p.target_date "
                "FROM project_steps s JOIN projects p ON p.id = s.project_id "
                "WHERE s.deleted_at IS NOT NULL "
                "ORDER BY s.deleted_at DESC LIMIT ?",
                (int(limit),),
            ).fetchall()
            return _as_dicts(rows)
        finally:
            conn.close()

    def list_recent_memos(self, limit: int = 4) -> list[dict[str, Any]]:
        """最近灵感：带 memo 的项目（倒序），用于左栏灵感速览。"""
        conn = self.connect()
        try:
            rows = conn.execute(
                "SELECT id, title, target_date, category_tag, memo_markdown, updated_at "
                "FROM projects WHERE deleted_at IS NULL AND TRIM(memo_markdown) <> '' "
                "ORDER BY updated_at DESC, id DESC LIMIT ?",
                (int(limit),),
            ).fetchall()
            results = []
            for row in rows:
                item = dict(row)
                first_line = next(
                    (line.strip(" -#*\t") for line in row["memo_markdown"].splitlines() if line.strip()),
                    "",
                )
                item["snippet"] = first_line[:48]
                results.append(item)
            return results
        finally:
            conn.close()

    # ---------- 闹钟 / 专注（Phase 8） ----------
    def list_alarms(self, *, include_deleted: bool = False) -> list[dict[str, Any]]:
        sql = "SELECT * FROM alarms"
        if not include_deleted:
            sql += " WHERE deleted_at IS NULL"
        sql += " ORDER BY alarm_time, id"
        conn = self.connect()
        try:
            return _as_dicts(conn.execute(sql).fetchall())
        finally:
            conn.close()

    def get_alarm(self, alarm_id: int, *, include_deleted: bool = False) -> dict[str, Any] | None:
        sql = "SELECT * FROM alarms WHERE id = ?"
        if not include_deleted:
            sql += " AND deleted_at IS NULL"
        conn = self.connect()
        try:
            row = conn.execute(sql, (alarm_id,)).fetchone()
            return dict(row) if row else None
        finally:
            conn.close()

    def create_alarm(
        self,
        *,
        title: str,
        alarm_time: str,
        repeat_rule: str = "once",
        repeat_days: str = "",
        sound_id: str = "morning-bowl",
        project_id: int | None = None,
    ) -> int:
        with self.transaction() as conn:
            cur = conn.execute(
                "INSERT INTO alarms (title, alarm_time, repeat_rule, repeat_days, sound_id, project_id) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (title, alarm_time, repeat_rule, repeat_days, sound_id, project_id),
            )
            return int(cur.lastrowid)

    def update_alarm(self, alarm_id: int, **fields: Any) -> None:
        allowed = {"title", "alarm_time", "repeat_rule", "repeat_days", "sound_id", "is_enabled", "project_id"}
        unknown = set(fields) - allowed
        if unknown:
            raise ValueError(f"不允许更新的字段: {sorted(unknown)}")
        if not fields:
            return
        assignments = ", ".join(f"{name} = ?" for name in fields)
        with self.transaction() as conn:
            conn.execute(
                f"UPDATE alarms SET {assignments} WHERE id = ? AND deleted_at IS NULL",
                (*fields.values(), alarm_id),
            )

    def soft_delete_alarm(self, alarm_id: int) -> None:
        with self.transaction() as conn:
            conn.execute(
                "UPDATE alarms SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL",
                (_now(), alarm_id),
            )

    def set_alarm_enabled(self, alarm_id: int, enabled: bool) -> None:
        with self.transaction() as conn:
            conn.execute(
                "UPDATE alarms SET is_enabled = ? WHERE id = ? AND deleted_at IS NULL",
                (1 if enabled else 0, alarm_id),
            )

    def snooze_alarm(self, alarm_id: int, until_iso: str) -> None:
        with self.transaction() as conn:
            conn.execute(
                "UPDATE alarms SET snoozed_until = ? WHERE id = ? AND deleted_at IS NULL",
                (until_iso, alarm_id),
            )

    def dismiss_alarm(self, alarm_id: int) -> None:
        with self.transaction() as conn:
            conn.execute(
                "UPDATE alarms SET snoozed_until = NULL WHERE id = ? AND deleted_at IS NULL",
                (alarm_id,),
            )

    def fetch_due_alarms(self, now_iso: str, time_hhmm: str, weekday_iso: int) -> list[dict[str, Any]]:
        """调度器轮询：到点（含稍后提醒）且符合重复规则的闹钟；已触发的打标防止重复。"""
        conn = self.connect()
        try:
            rows = conn.execute(
                "SELECT * FROM alarms WHERE deleted_at IS NULL AND is_enabled = 1 AND ("
                "  (snoozed_until IS NOT NULL AND snoozed_until <= ?) OR"
                "  (alarm_time = ? AND (last_fired_at IS NULL OR last_fired_at <> ?))"
                ")",
                (now_iso, time_hhmm, now_iso[:16]),
            ).fetchall()
            due = []
            for row in rows:
                alarm = dict(row)
                if alarm.get("snoozed_until") and alarm["snoozed_until"] <= now_iso:
                    due.append(alarm)  # 稍后提醒命中，与规则无关
                    continue
                rule = alarm["repeat_rule"]
                if rule == "daily":
                    due.append(alarm)
                elif rule == "weekdays" and weekday_iso <= 5:
                    due.append(alarm)
                elif rule == "custom":
                    days = {int(d) for d in str(alarm["repeat_days"]).replace(" ", "").split(",") if d}
                    if weekday_iso in days:
                        due.append(alarm)
                elif rule == "once":
                    due.append(alarm)
            return due
        finally:
            conn.close()

    def mark_alarm_fired(self, alarm_id: int, now_iso: str, *, disable_once: bool = False) -> None:
        with self.transaction() as conn:
            conn.execute(
                "UPDATE alarms SET last_fired_at = ?, snoozed_until = NULL, "
                "is_enabled = CASE WHEN ? THEN 0 ELSE is_enabled END WHERE id = ?",
                (now_iso, 1 if disable_once else 0, alarm_id),
            )

    def record_focus_session(self, title: str, minutes: int, started_at: str) -> int:
        with self.transaction() as conn:
            cur = conn.execute(
                "INSERT INTO focus_sessions (title, minutes, started_at) VALUES (?, ?, ?)",
                (title, int(minutes), started_at),
            )
            return int(cur.lastrowid)

    def focus_stats_today(self) -> dict[str, int]:
        conn = self.connect()
        try:
            row = conn.execute(
                "SELECT COUNT(*) AS n, COALESCE(SUM(minutes), 0) AS m FROM focus_sessions "
                "WHERE deleted_at IS NULL AND date(started_at) = date('now', 'localtime')"
            ).fetchone()
            return {"sessions_today": int(row["n"]), "minutes_today": int(row["m"])}
        finally:
            conn.close()

    def export_backup(self, backup_dir: Path | None = None) -> dict[str, Any]:
        """WAL 安全备份：sqlite3 backup API 一致性复制到 data/backups/（绝不覆盖旧档）。"""
        target_dir = backup_dir or (DATA_DIR / "backups")
        target_dir.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        target = target_dir / f"vin-mica-{stamp}.db"
        source = self.connect()
        destination = sqlite3.connect(target)
        try:
            source.backup(destination)
        finally:
            destination.close()
            source.close()
        return {"path": str(target), "size": target.stat().st_size}

    # ---------- project_steps ----------
    def add_step(
        self, project_id: int, content: str, *, sort_order: int | None = None
    ) -> int:
        with self.transaction() as conn:
            if sort_order is None:
                sort_order = conn.execute(
                    "SELECT COALESCE(MAX(sort_order), -1) + 1 FROM project_steps "
                    "WHERE project_id = ? AND deleted_at IS NULL",
                    (project_id,),
                ).fetchone()[0]
            cur = conn.execute(
                "INSERT INTO project_steps (project_id, content, sort_order) VALUES (?, ?, ?)",
                (project_id, content, sort_order),
            )
            return int(cur.lastrowid)

    def update_step(
        self, step_id: int, *, content: str | None = None, is_done: bool | None = None
    ) -> None:
        assignments: list[str] = []
        args: list[Any] = []
        if content is not None:
            assignments.append("content = ?")
            args.append(content)
        if is_done is not None:
            assignments.append("is_done = ?")
            args.append(1 if is_done else 0)
        if not assignments:
            return
        with self.transaction() as conn:
            conn.execute(
                f"UPDATE project_steps SET {', '.join(assignments)} "
                "WHERE id = ? AND deleted_at IS NULL",
                (*args, step_id),
            )

    def soft_delete_step(self, step_id: int) -> None:
        with self.transaction() as conn:
            conn.execute(
                "UPDATE project_steps SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL",
                (_now(), step_id),
            )

    def get_step(self, step_id: int, *, include_deleted: bool = False) -> dict[str, Any] | None:
        sql = "SELECT * FROM project_steps WHERE id = ?"
        if not include_deleted:
            sql += " AND deleted_at IS NULL"
        conn = self.connect()
        try:
            row = conn.execute(sql, (step_id,)).fetchone()
            return dict(row) if row else None
        finally:
            conn.close()

    def restore_step(self, step_id: int) -> None:
        with self.transaction() as conn:
            row = conn.execute(
                "SELECT s.project_id FROM project_steps s "
                "JOIN projects p ON p.id = s.project_id "
                "WHERE s.id = ? AND p.deleted_at IS NULL",
                (step_id,),
            ).fetchone()
            if row is None:
                raise ValueError("步骤不存在，或所属项目已在回收站")
            conn.execute(
                "UPDATE project_steps SET deleted_at = NULL WHERE id = ?", (step_id,)
            )

    def list_steps(self, project_id: int, *, include_deleted: bool = False) -> list[dict[str, Any]]:
        sql = "SELECT * FROM project_steps WHERE project_id = ?"
        if not include_deleted:
            sql += " AND deleted_at IS NULL"
        sql += " ORDER BY sort_order, id"
        conn = self.connect()
        try:
            return _as_dicts(conn.execute(sql, (project_id,)).fetchall())
        finally:
            conn.close()
