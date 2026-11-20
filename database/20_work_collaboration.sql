-- Apply once after 18_employee_profile.sql. Adds new tables without changing existing rows.
CREATE TABLE oa_daily_report (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  author_id BIGINT NOT NULL,
  report_date DATE NOT NULL,
  completed VARCHAR(4000) NOT NULL,
  next_plan VARCHAR(4000) NOT NULL,
  blockers VARCHAR(4000) NOT NULL,
  submitted_at DATETIME(3) NULL,
  revision INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_daily_author_date (author_id, report_date),
  FOREIGN KEY (author_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE oa_work_task (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  creator_id BIGINT NOT NULL,
  assignee_id BIGINT NOT NULL,
  title VARCHAR(160) NOT NULL,
  description VARCHAR(4000) NOT NULL,
  due_date DATE NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'OPEN',
  created_at DATETIME(3) NOT NULL,
  CHECK (status IN ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED')),
  INDEX idx_work_task_creator (creator_id, id),
  INDEX idx_work_task_assignee (assignee_id, id),
  FOREIGN KEY (creator_id) REFERENCES org_employee(id),
  FOREIGN KEY (assignee_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE oa_work_task_event (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  task_id BIGINT NOT NULL,
  actor_id BIGINT NOT NULL,
  status VARCHAR(16) NOT NULL,
  occurred_at DATETIME(3) NOT NULL,
  INDEX idx_work_task_event (task_id, id),
  FOREIGN KEY (task_id) REFERENCES oa_work_task(id),
  FOREIGN KEY (actor_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
