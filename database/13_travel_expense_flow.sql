-- Travel expense approval linkage. Existing drafts remain unchanged; MySQL DDL implicitly commits.
ALTER TABLE oa_travel_expense_draft
  ADD COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '关联的 Flowable 流程实例 ID',
  ADD COLUMN submitted_at DATETIME(3) NULL COMMENT '报销单提交审批时间；空表示尚未提交',
  ADD UNIQUE KEY uk_expense_draft_process (process_instance_id);
