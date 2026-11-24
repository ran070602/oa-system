-- 仅新增操作审计表；不迁移旧实例、不修改引擎表。先核对目标库和表不存在，再执行一次。
CREATE TABLE oa_approval_operation_event (
 id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '操作流水',
 business_type VARCHAR(32) NOT NULL COMMENT '受控业务类型',
 application_id BIGINT NOT NULL COMMENT '对应业务申请 ID',
 process_instance_id VARCHAR(64) NOT NULL COMMENT '引擎流程实例',
 actor_id BIGINT NOT NULL COMMENT '操作人员工 ID',
 actor_name VARCHAR(100) NOT NULL COMMENT '操作人姓名快照',
 action VARCHAR(24) NOT NULL COMMENT '独立操作或常规决定',
 task_id VARCHAR(64) NULL COMMENT '被消费的任务 ID',
 node_key VARCHAR(100) NULL COMMENT '业务审批节点',
 node_name VARCHAR(255) NULL COMMENT '节点名称快照',
 task_kind VARCHAR(24) NOT NULL COMMENT 'BUSINESS / ADD_SIGN_BEFORE / ADD_SIGN_AFTER',
 target_employee_id BIGINT NULL COMMENT '目标员工 ID',
 target_employee_name VARCHAR(100) NULL COMMENT '目标姓名快照',
 comment_text VARCHAR(500) NULL COMMENT '意见或原因',
 occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '北京时间',
 UNIQUE KEY uk_operation_task(task_id),
 KEY idx_operation_application(business_type,application_id,occurred_at,id),
 KEY idx_operation_actor(actor_id,occurred_at,id),
 FOREIGN KEY (actor_id) REFERENCES org_employee(id),
 FOREIGN KEY (target_employee_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='通用审批操作审计；不保存审批执行状态';
