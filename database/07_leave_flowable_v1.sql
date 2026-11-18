-- V1 additive migration. Review and execute once against the chosen OA schema.
-- MySQL DDL implicitly commits; inspect existing columns/indexes before retrying.
-- Existing rows remain unchanged and NULL means legacy, not an inferred state.
ALTER TABLE oa_leave_application
  ADD COLUMN leave_type VARCHAR(24) NULL COMMENT '假别：PERSONAL 事假，ANNUAL 年假，SICK 病假，COMPENSATORY 调休；空表示历史数据',
  ADD COLUMN request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '提交请求标识；同一申请人重试同次请求时复用',
  ADD COLUMN request_fingerprint BINARY(32) NULL COMMENT '请求内容的 SHA-256 摘要，用于检测同一请求标识下的内容变更',
  ADD COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '关联的 Flowable 流程实例 ID',
  ADD UNIQUE KEY uk_leave_applicant_request (applicant_id, request_id),
  ADD UNIQUE KEY uk_leave_process_instance (process_instance_id),
  ADD KEY idx_leave_applicant_interval (applicant_id, start_at, end_at);
