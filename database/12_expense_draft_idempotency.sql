-- Existing drafts remain unchanged; MySQL DDL implicitly commits.
ALTER TABLE oa_travel_expense_draft
  ADD COLUMN request_id CHAR(36) NULL,
  ADD COLUMN request_fingerprint BINARY(32) NULL,
  ADD UNIQUE KEY uk_expense_draft_request (applicant_id,request_id);
