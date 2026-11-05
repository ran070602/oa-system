-- Add retry timing to the existing authentication session table.
-- Run once against the explicitly selected database after 05_auth_session.sql.
ALTER TABLE sys_auth_session ADD COLUMN rotated_at DATETIME(3) NULL;
