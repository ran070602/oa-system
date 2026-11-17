-- Existing drafts remain unchanged; MySQL DDL implicitly commits.
ALTER TABLE oa_travel_expense_draft
  -- 客户端请求标识；同一申请人重试同一次提交时复用
  ADD COLUMN request_id CHAR(36) NULL,
  -- 请求内容摘要，用于识别同一请求标识下的内容变更
  ADD COLUMN request_fingerprint BINARY(32) NULL,
  ADD UNIQUE KEY uk_expense_draft_request (applicant_id,request_id);
