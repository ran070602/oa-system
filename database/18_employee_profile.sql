ALTER TABLE org_employee
    ADD COLUMN hire_date DATE NULL COMMENT '员工入职日期；空表示未维护',
    ADD COLUMN direct_manager_id BIGINT NULL COMMENT '直属负责人 ID；空表示未维护',
    ADD CONSTRAINT fk_org_employee_direct_manager FOREIGN KEY (direct_manager_id) REFERENCES org_employee(id);
