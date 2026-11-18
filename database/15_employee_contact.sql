-- Apply once after reviewing existing columns; preserves existing employee rows.
ALTER TABLE org_employee
    ADD COLUMN phone VARCHAR(32) NULL COMMENT '员工联系电话；空表示未提供',
    ADD COLUMN email VARCHAR(254) NULL COMMENT '员工联系邮箱；空表示未提供';
