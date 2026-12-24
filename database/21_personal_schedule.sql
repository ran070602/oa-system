CREATE TABLE oa_personal_schedule (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  owner_id BIGINT NOT NULL,
  title VARCHAR(160) NOT NULL,
  description VARCHAR(4000) NOT NULL,
  start_at DATETIME(3) NOT NULL,
  end_at DATETIME(3) NOT NULL,
  cancelled_at DATETIME(3) NULL,
  revision INT NOT NULL DEFAULT 0,
  CHECK (end_at > start_at),
  INDEX idx_schedule_owner_start (owner_id, cancelled_at, start_at, id),
  FOREIGN KEY (owner_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
