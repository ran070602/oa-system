-- 加班、转正、离职申请。仅新增两表，不改员工状态、账号或既有业务数据。
-- 先 SELECT DATABASE() 确认目标，并检查两表是否已存在；DDL 隐式提交，不盲目重跑。
-- 依赖 org_employee；审批运行数据由同库 Flowable 管理。无需执行费用报销草稿迁移 22。
CREATE TABLE oa_staff_application (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '申请编号',
  applicant_id BIGINT NOT NULL COMMENT '申请人员工编号',
  business_type VARCHAR(20) NOT NULL COMMENT 'overtime / regularization / resignation',
  overtime_type VARCHAR(20) NULL COMMENT 'WORKDAY / REST_DAY / PUBLIC_HOLIDAY',
  start_at DATETIME NULL COMMENT '北京时间加班开始整点',
  end_at DATETIME NULL COMMENT '北京时间加班结束整点（不含）',
  effective_date DATE NULL COMMENT '期望转正或离职日期，不自动触发档案变更',
  reason VARCHAR(500) NULL COMMENT '加班或离职事由',
  work_summary VARCHAR(2000) NULL COMMENT '转正工作总结',
  handover_plan VARCHAR(2000) NULL COMMENT '离职交接说明（选填）',
  request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '客户端幂等键',
  request_fingerprint BINARY(32) NOT NULL COMMENT '规范化请求 SHA-256',
  process_instance_id VARCHAR(64) NULL COMMENT 'Flowable 实例编号',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '提交时间',
  CONSTRAINT fk_staff_applicant FOREIGN KEY (applicant_id) REFERENCES org_employee(id),
  CONSTRAINT ck_staff_form CHECK (
    (business_type='overtime' AND overtime_type IS NOT NULL AND overtime_type IN ('WORKDAY','REST_DAY','PUBLIC_HOLIDAY')
      AND start_at IS NOT NULL AND end_at IS NOT NULL AND end_at > start_at AND reason IS NOT NULL
      AND effective_date IS NULL AND work_summary IS NULL AND handover_plan IS NULL)
    OR (business_type='regularization' AND effective_date IS NOT NULL AND work_summary IS NOT NULL
      AND overtime_type IS NULL AND start_at IS NULL AND end_at IS NULL AND reason IS NULL AND handover_plan IS NULL)
    OR (business_type='resignation' AND effective_date IS NOT NULL AND reason IS NOT NULL
      AND overtime_type IS NULL AND start_at IS NULL AND end_at IS NULL AND work_summary IS NULL)
  ),
  UNIQUE KEY uk_staff_request (applicant_id,business_type,request_id),
  UNIQUE KEY uk_staff_process (process_instance_id),
  KEY idx_staff_owner (applicant_id,business_type,created_at,id),
  KEY idx_staff_period (applicant_id,business_type,start_at,end_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='员工加班及人事申请，审批状态以 Flowable 为准';

CREATE TABLE oa_staff_application_event (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '事件编号',
  application_id BIGINT NOT NULL COMMENT '申请编号',
  actor_id BIGINT NOT NULL COMMENT '操作人员工编号',
  actor_name VARCHAR(100) NOT NULL COMMENT '操作人姓名快照',
  action VARCHAR(16) NOT NULL COMMENT 'APPROVE / REJECT / WITHDRAW',
  task_id VARCHAR(64) NULL COMMENT '办理的 Flowable 任务编号',
  node_name VARCHAR(100) NULL COMMENT '审批节点名称快照',
  comment_text VARCHAR(500) NULL COMMENT '审批意见',
  occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '发生时间',
  CONSTRAINT fk_staff_event_application FOREIGN KEY (application_id) REFERENCES oa_staff_application(id),
  CONSTRAINT fk_staff_event_actor FOREIGN KEY (actor_id) REFERENCES org_employee(id),
  CONSTRAINT ck_staff_event_action CHECK (action IN ('APPROVE','REJECT','WITHDRAW')),
  UNIQUE KEY uk_staff_event_task (task_id),
  KEY idx_staff_event_application (application_id,occurred_at,id),
  KEY idx_staff_event_actor (actor_id,occurred_at,id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='员工申请操作记录，应用层仅追加';
