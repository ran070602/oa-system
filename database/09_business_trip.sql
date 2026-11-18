-- Business trip requests. Apply only after inspecting the target schema and backup plan.
-- Existing leave records are not changed. Workflow state remains owned by Flowable.
CREATE TABLE oa_business_trip (
    id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
    applicant_id BIGINT NOT NULL COMMENT '申请人员工 ID，关联 org_employee.id',
    business_type VARCHAR(32) NOT NULL COMMENT '事由类型：BUSINESS_NEGOTIATION 商务洽谈，MEETING_TRAINING 会议培训，INTERNAL_COLLABORATION 内部协作，OTHER 其他',
    departure_city VARCHAR(255) NOT NULL COMMENT '出发城市',
    destination_city VARCHAR(255) NOT NULL COMMENT '目的城市',
    start_at DATETIME(3) NOT NULL COMMENT '申请开始时间，北京时间，精确到毫秒',
    end_at DATETIME(3) NOT NULL COMMENT '申请结束时间，北京时间，精确到毫秒',
    estimated_amount DECIMAL(18,2) NULL COMMENT '出差预估金额，保留两位小数；空表示未填写',
    purpose TEXT NOT NULL COMMENT '业务事由',
    remark TEXT NULL COMMENT '补充说明',
    request_id CHAR(36) NOT NULL COMMENT '提交请求标识；同一申请人重试同次请求时复用',
    request_fingerprint BINARY(32) NOT NULL COMMENT '请求内容的 SHA-256 摘要，用于检测同一请求标识下的内容变更',
    process_instance_id VARCHAR(64) NULL COMMENT '关联的 Flowable 流程实例 ID',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
    PRIMARY KEY (id),
    UNIQUE KEY uk_trip_request (applicant_id, request_id),
    UNIQUE KEY uk_trip_process (process_instance_id),
    KEY idx_trip_period (applicant_id, start_at, end_at),
    CONSTRAINT fk_trip_applicant FOREIGN KEY (applicant_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='出差申请及 Flowable 流程关联';
