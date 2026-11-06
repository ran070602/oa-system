-- V1 additive migration. Review and execute once against the chosen OA schema.
-- MySQL DDL implicitly commits; inspect existing columns/indexes before retrying.
-- Existing rows remain unchanged and NULL means legacy, not an inferred state.
ALTER TABLE oa_leave_application
  ADD COLUMN leave_type VARCHAR(24) NULL,
  ADD COLUMN request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD COLUMN request_fingerprint BINARY(32) NULL,
  ADD COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  ADD UNIQUE KEY uk_leave_applicant_request (applicant_id, request_id),
  ADD UNIQUE KEY uk_leave_process_instance (process_instance_id),
  ADD KEY idx_leave_applicant_interval (applicant_id, start_at, end_at);
