-- Apply to the intended isolated test schema first. MySQL DDL commits implicitly.
-- Existing users are preserved. Each login creates a separate revocable session.
CREATE TABLE sys_auth_session (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin COMMENT '登录会话 UUID' PRIMARY KEY,
  user_id BIGINT NOT NULL COMMENT '登录账号 ID，关联 sys_user.id',
  refresh_hash BINARY(32) NOT NULL COMMENT '当前刷新凭证哈希',
  previous_refresh_hash BINARY(32) NULL COMMENT '上一刷新凭证哈希，用于校验轮换后的重试',
  expires_at DATETIME(3) NOT NULL COMMENT '登录会话到期时间，UTC',
  revoked_at DATETIME(3) NULL COMMENT '登录会话撤销时间，UTC；空表示未撤销',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '登录会话创建时间，UTC',
  INDEX idx_auth_session_user (user_id),
  INDEX idx_auth_session_expiry (expires_at),
  FOREIGN KEY (user_id) REFERENCES sys_user(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='登录会话及刷新凭证轮换信息';
