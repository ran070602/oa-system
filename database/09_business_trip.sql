-- Business trip requests. Apply only after inspecting the target schema and backup plan.
-- Existing leave records are not changed. Workflow state remains owned by Flowable.
-- 出差申请及流程关联
CREATE TABLE oa_business_trip (
    id BIGINT NOT NULL AUTO_INCREMENT,
    applicant_id BIGINT NOT NULL,
    business_type VARCHAR(32) NOT NULL,
    departure_city VARCHAR(255) NOT NULL,
    destination_city VARCHAR(255) NOT NULL,
    start_at DATETIME(3) NOT NULL,
    end_at DATETIME(3) NOT NULL,
    estimated_amount DECIMAL(18,2) NULL,
    purpose TEXT NOT NULL,
    remark TEXT NULL,
  -- 客户端请求标识；同一申请人重试同一次提交时复用
    request_id CHAR(36) NOT NULL,
  -- 请求内容摘要，用于识别同一请求标识下的内容变更
    request_fingerprint BINARY(32) NOT NULL,
  -- Flowable 流程实例标识，用于关联任务和引擎历史
    process_instance_id VARCHAR(64) NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY uk_trip_request (applicant_id, request_id),
    UNIQUE KEY uk_trip_process (process_instance_id),
    KEY idx_trip_period (applicant_id, start_at, end_at),
    CONSTRAINT fk_trip_applicant FOREIGN KEY (applicant_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
