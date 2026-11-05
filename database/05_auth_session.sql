-- Apply to the intended isolated test schema first. MySQL DDL commits implicitly.
-- Existing users are preserved. Each login creates a separate revocable session.
CREATE TABLE sys_auth_session (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin PRIMARY KEY,
  user_id BIGINT NOT NULL,
  refresh_hash BINARY(32) NOT NULL,
  previous_refresh_hash BINARY(32) NULL,
  expires_at DATETIME(3) NOT NULL,
  revoked_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX idx_auth_session_user (user_id),
  INDEX idx_auth_session_expiry (expires_at),
  FOREIGN KEY (user_id) REFERENCES sys_user(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
