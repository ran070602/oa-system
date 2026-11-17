-- V1 additive migration. Review and execute once against the chosen OA schema.
-- MySQL DDL implicitly commits; inspect existing columns/indexes before retrying.
-- Existing rows remain unchanged and NULL means legacy, not an inferred state.
ALTER TABLE oa_leave_application
  ADD COLUMN leave_type VARCHAR(24) NULL,
  -- 客户端请求标识；同一申请人重试同一次提交时复用
  ADD COLUMN request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  -- 请求内容摘要，用于识别同一请求标识下的内容变更
  ADD COLUMN request_fingerprint BINARY(32) NULL,
  -- Flowable 流程实例标识，用于关联任务和引擎历史
  ADD COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD UNIQUE KEY uk_leave_applicant_request (applicant_id, request_id),
  ADD UNIQUE KEY uk_leave_process_instance (process_instance_id),
  ADD KEY idx_leave_applicant_interval (applicant_id, start_at, end_at);
