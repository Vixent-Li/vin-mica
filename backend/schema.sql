-- ============================================================
-- Notey 本地数据层 Schema（SQLite · data/notey.db）
-- 三层数据模型：具体日期 -> 独立事情/项目卡片 -> 勾选子步骤 + 自由灵感备注
-- 数据安全（元指令 4.4）：禁止硬删除，统一软删除标记 deleted_at，支持回收恢复
-- ============================================================

PRAGMA foreign_keys = ON;

-- ---------- 第一层：独立事情 / 项目卡片 ----------
CREATE TABLE IF NOT EXISTS projects (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    target_date   TEXT    NOT NULL,                          -- 计划日期 YYYY-MM-DD
    title         TEXT    NOT NULL,
    category_tag  TEXT    NOT NULL DEFAULT '日常',            -- 工作 / Idea / 日常 ...
    accent_color  TEXT    NOT NULL DEFAULT '#8A9A8B',         -- 卡片强调色（十六进制）
    memo_markdown TEXT    NOT NULL DEFAULT '',                -- 长文灵感与细节备注（Markdown）
    is_completed  INTEGER NOT NULL DEFAULT 0 CHECK (is_completed IN (0, 1)),
    sort_order    INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    updated_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    rollover_origin_date TEXT,                               -- 顺延起始日（首次顺延前的原始日期）
    rollover_count       INTEGER NOT NULL DEFAULT 0,          -- 累计顺延次数（撤销顺延后清零）
    deleted_at    TEXT,                                      -- 软删除标记；NULL = 存活
    CHECK (length(target_date) = 10)
);

CREATE INDEX IF NOT EXISTS idx_projects_date_order ON projects (target_date, sort_order);
CREATE INDEX IF NOT EXISTS idx_projects_alive      ON projects (deleted_at);

-- ---------- 第二层：事情内部的子步骤 / 流程 ----------
CREATE TABLE IF NOT EXISTS project_steps (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
    content    TEXT    NOT NULL,
    is_done    INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    deleted_at TEXT                                          -- 扩展字段：子步骤同为用户手写内容，遵守软删除红线
);

CREATE INDEX IF NOT EXISTS idx_steps_project_order ON project_steps (project_id, sort_order);

-- ---------- 第三层：应用设置（窗口坐标 / 主题 / 置顶状态） ----------
CREATE TABLE IF NOT EXISTS app_settings (
    key        TEXT NOT NULL PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

-- ---------- 维护触发器：自动刷新 updated_at ----------
CREATE TRIGGER IF NOT EXISTS trg_projects_touch
AFTER UPDATE ON projects
FOR EACH ROW
BEGIN
    UPDATE projects SET updated_at = datetime('now', 'localtime') WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_settings_touch
AFTER UPDATE ON app_settings
FOR EACH ROW
BEGIN
    UPDATE app_settings SET updated_at = datetime('now', 'localtime') WHERE key = NEW.key;
END;

-- ---------- 闹钟与提醒（Phase 8） ----------
CREATE TABLE IF NOT EXISTS alarms (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    title         TEXT    NOT NULL,
    alarm_time    TEXT    NOT NULL,                        -- HH:MM
    repeat_rule   TEXT    NOT NULL DEFAULT 'once',         -- once / daily / weekdays / custom
    repeat_days   TEXT    NOT NULL DEFAULT '',             -- custom：ISO 周一=1，逗号分隔
    sound_id      TEXT    NOT NULL DEFAULT 'morning-bowl',
    is_enabled    INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
    project_id    INTEGER REFERENCES projects (id) ON DELETE SET NULL,
    last_fired_at TEXT,                                    -- 防同一分钟重复触发
    snoozed_until TEXT,                                    -- 稍后提醒（5 分钟）截止时刻
    created_at    TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    deleted_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_alarms_alive ON alarms (deleted_at, is_enabled);

-- ---------- 专注记录（Focus Timer） ----------
CREATE TABLE IF NOT EXISTS focus_sessions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT    NOT NULL DEFAULT '',
    minutes    INTEGER NOT NULL,
    started_at TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    deleted_at TEXT
);

-- ---------- 默认设置种子 ----------
INSERT OR IGNORE INTO app_settings (key, value) VALUES
    ('theme',              'light'),
    ('always_on_top',      '0'),
    ('window_main_bounds', '{"x":120,"y":120,"width":1120,"height":760}'),
    ('window_modal_bounds','{"x":0,"y":0,"width":420,"height":560}'),
    ('rollover_policy',    'auto');   -- 已确认（元指令 3）：自动顺延 + 可撤销
