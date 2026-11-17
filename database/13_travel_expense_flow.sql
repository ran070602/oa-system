-- Travel expense approval linkage. Existing drafts remain unchanged; MySQL DDL implicitly commits.
ALTER TABLE oa_travel_expense_draft
  -- Flowable 流程实例标识，用于关联任务和引擎历史
  ADD COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
  -- 草稿提交审批的时间
  ADD COLUMN submitted_at DATETIME(3) NULL,
  ADD UNIQUE KEY uk_expense_draft_process (process_instance_id);
