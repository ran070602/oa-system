-- Existing drafts remain unchanged; MySQL DDL implicitly commits.
ALTER TABLE oa_travel_expense_draft
  ADD COLUMN request_id CHAR(36) NULL COMMENT '提交请求标识；同一申请人重试同次请求时复用',
  ADD COLUMN request_fingerprint BINARY(32) NULL COMMENT '请求内容的 SHA-256 摘要，用于检测同一请求标识下的内容变更',
  ADD UNIQUE KEY uk_expense_draft_request (applicant_id,request_id);
