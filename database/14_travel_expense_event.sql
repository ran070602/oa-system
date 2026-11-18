-- Append-only travel expense action history. MySQL DDL commits implicitly.
CREATE TABLE oa_travel_expense_event (
  id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  application_id BIGINT NOT NULL COMMENT '业务申请 ID，关联 oa_travel_expense_draft.id',
  actor_id BIGINT NOT NULL COMMENT '操作人员工 ID，关联 org_employee.id',
  actor_name VARCHAR(100) NOT NULL COMMENT '操作时记录的员工姓名',
  action ENUM('APPROVE','REJECT','WITHDRAW') NOT NULL COMMENT '操作类型：APPROVE 同意，REJECT 拒绝，WITHDRAW 撤回',
  task_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '本次办理的 Flowable 任务 ID；撤回时可为空',
  node_name VARCHAR(255) NULL COMMENT '本次操作记录的流程节点名称',
  comment_text VARCHAR(2000) NULL COMMENT '办理意见',
  occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '操作记录时间，精确到毫秒',
  UNIQUE KEY uk_expense_event_task (task_id),
  KEY idx_expense_event_application (application_id, occurred_at, id),
  KEY idx_expense_event_actor (actor_id, occurred_at, id),
  CONSTRAINT fk_expense_event_application FOREIGN KEY (application_id) REFERENCES oa_travel_expense_draft(id),
  CONSTRAINT fk_expense_event_actor FOREIGN KEY (actor_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='差旅报销审批与撤回操作记录';

CREATE TRIGGER expense_event_no_update BEFORE UPDATE ON oa_travel_expense_event
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Travel expense events are append only';
CREATE TRIGGER expense_event_no_delete BEFORE DELETE ON oa_travel_expense_event
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Travel expense events are append only';
