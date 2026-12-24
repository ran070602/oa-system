-- 适用已完成 01、05–15 的业务表结构，16 可已执行。先核对目标库与 SHOW CREATE TABLE。
-- 仅更新 COMMENT；保留字段类型、默认值、可空性、自增及现有索引。
-- MySQL DDL 隐式提交，遇错停止并核对已执行部分。UTF-8 连接。
SET NAMES utf8mb4;

ALTER TABLE sys_user
  COMMENT = '登录账号',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN login_name VARCHAR(80) NOT NULL COMMENT '登录账号名',
  MODIFY COLUMN password_hash VARCHAR(255) NOT NULL COMMENT '密码哈希；不存储明文密码',
  MODIFY COLUMN enabled BOOLEAN NOT NULL DEFAULT TRUE COMMENT '账号是否启用：1 启用，0 禁用';

ALTER TABLE org_department
  COMMENT = '部门及上下级关系',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN dept_code VARCHAR(64) NOT NULL COMMENT '部门编码',
  MODIFY COLUMN name VARCHAR(100) NOT NULL COMMENT '名称',
  MODIFY COLUMN parent_id BIGINT COMMENT '上级部门 ID，关联 org_department.id；空表示无上级',
  MODIFY COLUMN manager_id BIGINT COMMENT '部门负责人员工 ID，关联 org_employee.id';

ALTER TABLE org_position
  COMMENT = '岗位字典',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN position_code VARCHAR(64) NOT NULL COMMENT '岗位编码',
  MODIFY COLUMN name VARCHAR(100) NOT NULL COMMENT '名称';

ALTER TABLE org_employee
  COMMENT = '员工及组织归属',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN employee_no VARCHAR(64) NOT NULL COMMENT '员工编号；Flowable 使用该编号标识办理人',
  MODIFY COLUMN name VARCHAR(100) NOT NULL COMMENT '员工姓名',
  MODIFY COLUMN department_id BIGINT NOT NULL COMMENT '所属部门 ID，关联 org_department.id',
  MODIFY COLUMN position_id BIGINT COMMENT '岗位 ID，关联 org_position.id；空表示未分配',
  MODIFY COLUMN user_id BIGINT COMMENT '登录账号 ID，关联 sys_user.id；空表示未关联账号',
  MODIFY COLUMN employment_status ENUM('ACTIVE','LEFT') NOT NULL COMMENT '在职状态：ACTIVE 在职，LEFT 离职',
  MODIFY COLUMN phone VARCHAR(32) NULL COMMENT '员工联系电话；空表示未提供',
  MODIFY COLUMN email VARCHAR(254) NULL COMMENT '员工联系邮箱；空表示未提供';

ALTER TABLE sys_role
  COMMENT = '角色字典',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN role_code VARCHAR(64) NOT NULL COMMENT '角色编码',
  MODIFY COLUMN name VARCHAR(100) NOT NULL COMMENT '名称';

ALTER TABLE sys_permission
  COMMENT = '权限点字典',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN permission_code VARCHAR(80) NOT NULL COMMENT '权限点编码',
  MODIFY COLUMN name VARCHAR(100) NOT NULL COMMENT '名称';

ALTER TABLE sys_user_role
  COMMENT = '登录账号与角色关联',
  MODIFY COLUMN user_id BIGINT NOT NULL COMMENT '登录账号 ID，关联 sys_user.id',
  MODIFY COLUMN role_id BIGINT NOT NULL COMMENT '角色 ID，关联 sys_role.id';

ALTER TABLE sys_role_permission
  COMMENT = '角色与权限点关联',
  MODIFY COLUMN role_id BIGINT NOT NULL COMMENT '角色 ID，关联 sys_role.id',
  MODIFY COLUMN permission_id BIGINT NOT NULL COMMENT '权限点 ID，关联 sys_permission.id';

ALTER TABLE oa_leave_application
  COMMENT = '请假申请及 Flowable 流程关联',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN applicant_id BIGINT NOT NULL COMMENT '申请人员工 ID，关联 org_employee.id',
  MODIFY COLUMN start_at DATETIME(3) NOT NULL COMMENT '申请开始时间，北京时间，精确到毫秒',
  MODIFY COLUMN end_at DATETIME(3) NOT NULL COMMENT '申请结束时间，北京时间，精确到毫秒',
  MODIFY COLUMN reason TEXT NOT NULL COMMENT '请假原因',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  MODIFY COLUMN leave_type VARCHAR(24) NULL COMMENT '假别：PERSONAL 事假，ANNUAL 年假，SICK 病假，COMPENSATORY 调休；空表示历史数据',
  MODIFY COLUMN request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '提交请求标识；同一申请人重试同次请求时复用',
  MODIFY COLUMN request_fingerprint BINARY(32) NULL COMMENT '请求内容的 SHA-256 摘要，用于检测同一请求标识下的内容变更',
  MODIFY COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '关联的 Flowable 流程实例 ID';

ALTER TABLE oa_approval_instance
  COMMENT = '历史版本审批实例；当前业务流程状态由 Flowable 管理',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN business_type VARCHAR(40) NOT NULL COMMENT '业务类型编码',
  MODIFY COLUMN business_id BIGINT NOT NULL COMMENT '业务单据主键，与 business_type 一起定位单据',
  MODIFY COLUMN status ENUM('PENDING','APPROVED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'PENDING' COMMENT '历史审批状态：PENDING 待审批，APPROVED 已通过，REJECTED 已拒绝，WITHDRAWN 已撤回',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒';

ALTER TABLE oa_approval_task
  COMMENT = '历史版本审批任务；当前业务待办由 Flowable 管理',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN instance_id BIGINT NOT NULL COMMENT '历史 OA 审批实例 ID，关联 oa_approval_instance.id',
  MODIFY COLUMN approver_id BIGINT NOT NULL COMMENT '审批人员工 ID，关联 org_employee.id',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒';

ALTER TABLE oa_approval_history
  COMMENT = '历史版本审批操作记录',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN instance_id BIGINT NOT NULL COMMENT '历史 OA 审批实例 ID，关联 oa_approval_instance.id',
  MODIFY COLUMN actor_id BIGINT NOT NULL COMMENT '操作人员工 ID，关联 org_employee.id',
  MODIFY COLUMN action ENUM('SUBMIT','APPROVE','REJECT','WITHDRAW') NOT NULL COMMENT '操作类型：SUBMIT 提交，APPROVE 同意，REJECT 拒绝，WITHDRAW 撤回',
  MODIFY COLUMN comment_text TEXT COMMENT '办理意见',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒';

ALTER TABLE sys_notification
  COMMENT = '账号接收的站内通知',
  MODIFY COLUMN id BIGINT AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN recipient_id BIGINT NOT NULL COMMENT '通知接收账号 ID，关联 sys_user.id',
  MODIFY COLUMN instance_id BIGINT COMMENT '历史 OA 审批实例 ID，关联 oa_approval_instance.id',
  MODIFY COLUMN title VARCHAR(200) NOT NULL COMMENT '通知标题',
  MODIFY COLUMN body TEXT NOT NULL COMMENT '通知正文',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  MODIFY COLUMN read_at DATETIME(3) COMMENT '通知阅读时间；空表示未读';

ALTER TABLE sys_auth_session
  COMMENT = '登录会话及刷新凭证轮换信息',
  MODIFY COLUMN id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin COMMENT '登录会话 UUID',
  MODIFY COLUMN user_id BIGINT NOT NULL COMMENT '登录账号 ID，关联 sys_user.id',
  MODIFY COLUMN refresh_hash BINARY(32) NOT NULL COMMENT '当前刷新凭证哈希',
  MODIFY COLUMN previous_refresh_hash BINARY(32) NULL COMMENT '上一刷新凭证哈希，用于校验轮换后的重试',
  MODIFY COLUMN expires_at DATETIME(3) NOT NULL COMMENT '登录会话到期时间，UTC',
  MODIFY COLUMN revoked_at DATETIME(3) NULL COMMENT '登录会话撤销时间，UTC；空表示未撤销',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '登录会话创建时间，UTC',
  MODIFY COLUMN rotated_at DATETIME(3) NULL COMMENT '最近一次刷新凭证轮换时间，UTC；用于判断重试窗口';

ALTER TABLE oa_leave_event
  COMMENT = '请假审批与撤回操作记录',
  MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN application_id BIGINT NOT NULL COMMENT '业务申请 ID，关联 oa_leave_application.id',
  MODIFY COLUMN actor_id BIGINT NOT NULL COMMENT '操作人员工 ID，关联 org_employee.id',
  MODIFY COLUMN actor_name VARCHAR(100) NOT NULL COMMENT '操作时记录的员工姓名',
  MODIFY COLUMN action ENUM('APPROVE','REJECT','WITHDRAW') NOT NULL COMMENT '操作类型：APPROVE 同意，REJECT 拒绝，WITHDRAW 撤回',
  MODIFY COLUMN task_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '本次办理的 Flowable 任务 ID；撤回时可为空',
  MODIFY COLUMN node_name VARCHAR(255) NULL COMMENT '本次操作记录的流程节点名称',
  MODIFY COLUMN comment_text VARCHAR(2000) NULL COMMENT '办理意见',
  MODIFY COLUMN occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '操作记录时间，精确到毫秒';

ALTER TABLE oa_business_trip
  COMMENT = '出差申请及 Flowable 流程关联',
  MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN applicant_id BIGINT NOT NULL COMMENT '申请人员工 ID，关联 org_employee.id',
  MODIFY COLUMN business_type VARCHAR(32) NOT NULL COMMENT '事由类型：BUSINESS_NEGOTIATION 商务洽谈，MEETING_TRAINING 会议培训，INTERNAL_COLLABORATION 内部协作，OTHER 其他',
  MODIFY COLUMN departure_city VARCHAR(255) NOT NULL COMMENT '出发城市',
  MODIFY COLUMN destination_city VARCHAR(255) NOT NULL COMMENT '目的城市',
  MODIFY COLUMN start_at DATETIME(3) NOT NULL COMMENT '申请开始时间，北京时间，精确到毫秒',
  MODIFY COLUMN end_at DATETIME(3) NOT NULL COMMENT '申请结束时间，北京时间，精确到毫秒',
  MODIFY COLUMN estimated_amount DECIMAL(18,2) NULL COMMENT '出差预估金额，保留两位小数；空表示未填写',
  MODIFY COLUMN purpose TEXT NOT NULL COMMENT '业务事由',
  MODIFY COLUMN remark TEXT NULL COMMENT '补充说明',
  MODIFY COLUMN request_id CHAR(36) NOT NULL COMMENT '提交请求标识；同一申请人重试同次请求时复用',
  MODIFY COLUMN request_fingerprint BINARY(32) NOT NULL COMMENT '请求内容的 SHA-256 摘要，用于检测同一请求标识下的内容变更',
  MODIFY COLUMN process_instance_id VARCHAR(64) NULL COMMENT '关联的 Flowable 流程实例 ID',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒';

ALTER TABLE oa_business_trip_event
  COMMENT = '出差审批与撤回操作记录',
  MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN application_id BIGINT NOT NULL COMMENT '业务申请 ID，关联 oa_business_trip.id',
  MODIFY COLUMN actor_id BIGINT NOT NULL COMMENT '操作人员工 ID，关联 org_employee.id',
  MODIFY COLUMN actor_name VARCHAR(100) NOT NULL COMMENT '操作时记录的员工姓名',
  MODIFY COLUMN action ENUM('APPROVE','REJECT','WITHDRAW') NOT NULL COMMENT '操作类型：APPROVE 同意，REJECT 拒绝，WITHDRAW 撤回',
  MODIFY COLUMN task_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '本次办理的 Flowable 任务 ID；撤回时可为空',
  MODIFY COLUMN node_name VARCHAR(255) NULL COMMENT '本次操作记录的流程节点名称',
  MODIFY COLUMN comment_text VARCHAR(2000) NULL COMMENT '办理意见',
  MODIFY COLUMN occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '操作记录时间，精确到毫秒';

ALTER TABLE oa_travel_expense_draft
  COMMENT = '差旅报销单；包含草稿和提交审批后的单据',
  MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN applicant_id BIGINT NOT NULL COMMENT '申请人员工 ID，关联 org_employee.id',
  MODIFY COLUMN business_type VARCHAR(32) NOT NULL COMMENT '事由类型：BUSINESS_NEGOTIATION 商务洽谈，MEETING_TRAINING 会议培训，INTERNAL_COLLABORATION 内部协作，OTHER 其他',
  MODIFY COLUMN start_at DATETIME(3) NOT NULL COMMENT '申请开始时间，北京时间，精确到毫秒',
  MODIFY COLUMN end_at DATETIME(3) NOT NULL COMMENT '申请结束时间，北京时间，精确到毫秒',
  MODIFY COLUMN requested_amount DECIMAL(18,2) NULL COMMENT '申请报销金额，保留两位小数；空表示未填写',
  MODIFY COLUMN purpose TEXT NOT NULL COMMENT '业务事由',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  MODIFY COLUMN request_id CHAR(36) NULL COMMENT '提交请求标识；同一申请人重试同次请求时复用',
  MODIFY COLUMN request_fingerprint BINARY(32) NULL COMMENT '请求内容的 SHA-256 摘要，用于检测同一请求标识下的内容变更',
  MODIFY COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '关联的 Flowable 流程实例 ID',
  MODIFY COLUMN submitted_at DATETIME(3) NULL COMMENT '报销单提交审批时间；空表示尚未提交';

ALTER TABLE oa_travel_expense_attachment
  COMMENT = '报销附件元数据；文件内容保存在附件目录',
  MODIFY COLUMN id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT '附件 UUID；服务端存储标识',
  MODIFY COLUMN draft_id BIGINT NOT NULL COMMENT '所属报销单 ID，关联 oa_travel_expense_draft.id',
  MODIFY COLUMN original_name VARCHAR(255) NOT NULL COMMENT '上传时的原始文件名',
  MODIFY COLUMN content_type VARCHAR(32) NOT NULL COMMENT '文件内容类型（MIME）',
  MODIFY COLUMN byte_size BIGINT NOT NULL COMMENT '文件大小，单位为字节',
  MODIFY COLUMN created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒';

ALTER TABLE oa_travel_expense_event
  COMMENT = '差旅报销审批与撤回操作记录',
  MODIFY COLUMN id BIGINT NOT NULL AUTO_INCREMENT COMMENT '主键',
  MODIFY COLUMN application_id BIGINT NOT NULL COMMENT '业务申请 ID，关联 oa_travel_expense_draft.id',
  MODIFY COLUMN actor_id BIGINT NOT NULL COMMENT '操作人员工 ID，关联 org_employee.id',
  MODIFY COLUMN actor_name VARCHAR(100) NOT NULL COMMENT '操作时记录的员工姓名',
  MODIFY COLUMN action ENUM('APPROVE','REJECT','WITHDRAW') NOT NULL COMMENT '操作类型：APPROVE 同意，REJECT 拒绝，WITHDRAW 撤回',
  MODIFY COLUMN task_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '本次办理的 Flowable 任务 ID；撤回时可为空',
  MODIFY COLUMN node_name VARCHAR(255) NULL COMMENT '本次操作记录的流程节点名称',
  MODIFY COLUMN comment_text VARCHAR(2000) NULL COMMENT '办理意见',
  MODIFY COLUMN occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '操作记录时间，精确到毫秒';
