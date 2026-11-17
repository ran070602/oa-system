-- Add retry timing to the existing authentication session table.
-- Run once against the explicitly selected database after 05_auth_session.sql.
-- 最近一次刷新凭证轮换时间，用于校验旧凭证的重试窗口
ALTER TABLE sys_auth_session ADD COLUMN rotated_at DATETIME(3) NULL;
