-- 依赖 22；只新增普通费用报销审计，不改差旅报销表。
CREATE TABLE oa_expense_application_event (
 id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '事件 ID',
 application_id BIGINT NOT NULL COMMENT '费用报销申请 ID',
 actor_id BIGINT NOT NULL COMMENT '员工 ID',
 actor_name VARCHAR(100) NOT NULL COMMENT '姓名快照',
 action VARCHAR(16) NOT NULL COMMENT 'APPROVE / REJECT / WITHDRAW',
 task_id VARCHAR(64) NULL COMMENT '引擎任务 ID',
 node_name VARCHAR(255) NULL COMMENT '节点名称快照',
 comment_text VARCHAR(500) NULL COMMENT '意见',
 occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '北京时间',
 UNIQUE KEY uk_expense_event_task(task_id),
 KEY idx_expense_event_app(application_id,occurred_at,id),
 KEY idx_expense_event_actor(actor_id,occurred_at,id),
 FOREIGN KEY(application_id) REFERENCES oa_expense_application(id),
 FOREIGN KEY(actor_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='费用报销业务审计';
