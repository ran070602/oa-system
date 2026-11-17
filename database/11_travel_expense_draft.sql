-- Drafts only: no approval workflow or business result is implied.
-- 差旅报销申请及草稿信息
CREATE TABLE oa_travel_expense_draft (
  id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  applicant_id BIGINT NOT NULL,
  business_type VARCHAR(32) NOT NULL,
  start_at DATETIME(3) NOT NULL,
  end_at DATETIME(3) NOT NULL,
  requested_amount DECIMAL(18,2) NULL,
  purpose TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_expense_draft_owner (applicant_id,id),
  CONSTRAINT fk_expense_draft_owner FOREIGN KEY (applicant_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
-- 报销附件元数据，文件内容保存在附件目录
CREATE TABLE oa_travel_expense_attachment (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  -- 附件所属报销单的主键
  draft_id BIGINT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  content_type VARCHAR(32) NOT NULL,
  -- 附件长度，单位为字节
  byte_size BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_expense_attachment_draft (draft_id),
  CONSTRAINT fk_expense_attachment_draft FOREIGN KEY (draft_id) REFERENCES oa_travel_expense_draft(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
