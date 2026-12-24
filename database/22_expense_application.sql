-- 普通费用报销独立建表。执行前核对目标库。不会修改差旅报销及历史申请数据。
CREATE TABLE oa_expense_application (
    id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
    applicant_id BIGINT NOT NULL COMMENT '申请人员工 ID',
    budget_department_id BIGINT NOT NULL COMMENT '预算使用部门 ID',
    expense_type VARCHAR(64) NOT NULL COMMENT '报销类型',
    requested_amount DECIMAL(18,2) NOT NULL COMMENT '申请报销金额，人民币元',
    request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '提交幂等键',
    request_fingerprint BINARY(32) NOT NULL COMMENT '申请内容指纹',
    process_instance_id VARCHAR(64) NULL COMMENT '关联 Flowable 流程实例 ID',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，北京时间',
    PRIMARY KEY (id),
    UNIQUE KEY uk_expense_application_request (applicant_id, request_id),
    UNIQUE KEY uk_expense_application_process (process_instance_id),
    CONSTRAINT ck_expense_application_amount CHECK (requested_amount > 0),
    CONSTRAINT fk_expense_application_employee FOREIGN KEY (applicant_id) REFERENCES org_employee(id),
    CONSTRAINT fk_expense_application_department FOREIGN KEY (budget_department_id) REFERENCES org_department(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='普通费用报销及其流程关联';
