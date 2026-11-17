-- Apply to the intended isolated test schema first. MySQL DDL commits implicitly.
-- Existing users are preserved. Each login creates a separate revocable session.
-- 可独立撤销的登录会话
CREATE TABLE sys_auth_session (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  -- 登录账号主键，关联 sys_user.id
  user_id BIGINT NOT NULL,
  -- 当前刷新凭证的摘要
  refresh_hash BINARY(32) NOT NULL,
  -- 上一次轮换前的刷新凭证摘要，用于校验重试
  previous_refresh_hash BINARY(32) NULL,
  expires_at DATETIME(3) NOT NULL,
  -- 会话撤销时间，空表示尚未撤销
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_auth_session_user (user_id),
  INDEX idx_auth_session_expiry (expires_at),
  FOREIGN KEY (user_id) REFERENCES sys_user(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
