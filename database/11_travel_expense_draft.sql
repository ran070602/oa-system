-- Drafts only: no approval workflow or business result is implied.
CREATE TABLE oa_travel_expense_draft (
  id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  applicant_id BIGINT NOT NULL COMMENT '申请人员工 ID，关联 org_employee.id',
  business_type VARCHAR(32) NOT NULL COMMENT '事由类型：BUSINESS_NEGOTIATION 商务洽谈，MEETING_TRAINING 会议培训，INTERNAL_COLLABORATION 内部协作，OTHER 其他',
  start_at DATETIME(3) NOT NULL COMMENT '申请开始时间，北京时间，精确到毫秒',
  end_at DATETIME(3) NOT NULL COMMENT '申请结束时间，北京时间，精确到毫秒',
  requested_amount DECIMAL(18,2) NULL COMMENT '申请报销金额，保留两位小数；空表示未填写',
  purpose TEXT NOT NULL COMMENT '业务事由',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  KEY idx_expense_draft_owner (applicant_id,id),
  CONSTRAINT fk_expense_draft_owner FOREIGN KEY (applicant_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='差旅报销单；包含草稿和提交审批后的单据';
CREATE TABLE oa_travel_expense_attachment (
  id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '附件 UUID；服务端存储标识' PRIMARY KEY,
  draft_id BIGINT NOT NULL COMMENT '所属报销单 ID，关联 oa_travel_expense_draft.id',
  original_name VARCHAR(255) NOT NULL COMMENT '上传时的原始文件名',
  content_type VARCHAR(32) NOT NULL COMMENT '文件内容类型（MIME）',
  byte_size BIGINT NOT NULL COMMENT '文件大小，单位为字节',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  KEY idx_expense_attachment_draft (draft_id),
  CONSTRAINT fk_expense_attachment_draft FOREIGN KEY (draft_id) REFERENCES oa_travel_expense_draft(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='报销附件元数据；文件内容保存在附件目录';
