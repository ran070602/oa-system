-- Append-only travel expense action history. MySQL DDL commits implicitly.
CREATE TABLE oa_travel_expense_event (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  application_id BIGINT NOT NULL,
  -- 办理人的员工主键，关联 org_employee.id
  actor_id BIGINT NOT NULL,
  -- 办理时记录的员工姓名
  actor_name VARCHAR(100) NOT NULL,
  action ENUM('APPROVE','REJECT','WITHDRAW') NOT NULL,
  -- Flowable 任务标识，用于关联本次办理的任务
  task_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  node_name VARCHAR(255) NULL,
  comment_text VARCHAR(2000) NULL,
  -- 操作实际记录时间，精确到毫秒
  occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE KEY uk_expense_event_task (task_id),
  KEY idx_expense_event_application (application_id, occurred_at, id),
  KEY idx_expense_event_actor (actor_id, occurred_at, id),
  CONSTRAINT fk_expense_event_application FOREIGN KEY (application_id) REFERENCES oa_travel_expense_draft(id),
  CONSTRAINT fk_expense_event_actor FOREIGN KEY (actor_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TRIGGER expense_event_no_update BEFORE UPDATE ON oa_travel_expense_event
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Travel expense events are append only';
CREATE TRIGGER expense_event_no_delete BEFORE DELETE ON oa_travel_expense_event
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Travel expense events are append only';
