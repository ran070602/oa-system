-- Drafts only: no approval workflow or business result is implied.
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
CREATE TABLE oa_travel_expense_attachment (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  draft_id BIGINT NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  content_type VARCHAR(32) NOT NULL,
  byte_size BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_expense_attachment_draft (draft_id),
  CONSTRAINT fk_expense_attachment_draft FOREIGN KEY (draft_id) REFERENCES oa_travel_expense_draft(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
