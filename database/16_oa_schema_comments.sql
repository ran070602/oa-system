-- 适用于已执行 01–12 的 OA 库。先确认目标库与字段定义；仅添加元数据注释。
-- MySQL DDL 隐式提交。使用 UTF-8 连接；执行后用 SHOW FULL COLUMNS 核对。

ALTER TABLE sys_user
  COMMENT = '登录账号';

ALTER TABLE org_department
  COMMENT = '部门及上下级关系',
  MODIFY COLUMN manager_id BIGINT COMMENT '部门负责人的员工主键，关联 org_employee.id';

ALTER TABLE org_position
  COMMENT = '岗位字典';

ALTER TABLE org_employee
  COMMENT = '员工及组织归属';

ALTER TABLE sys_role
  COMMENT = '角色字典';

ALTER TABLE sys_permission
  COMMENT = '权限点字典';

ALTER TABLE sys_user_role
  COMMENT = '账号授予的角色';

ALTER TABLE sys_role_permission
  COMMENT = '角色包含的权限点';

ALTER TABLE oa_leave_application
  COMMENT = '请假申请及流程关联',
  MODIFY COLUMN request_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT '客户端请求标识；同一申请人重试同一次提交时复用',
  MODIFY COLUMN request_fingerprint BINARY(32) NULL COMMENT '请求内容摘要，用于识别同一请求标识下的内容变更',
  MODIFY COLUMN process_instance_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'Flowable 流程实例标识，用于关联任务和引擎历史';

ALTER TABLE oa_approval_instance
  COMMENT = '早期审批实例，现行业务流程状态由 Flowable 管理';

ALTER TABLE oa_approval_task
  COMMENT = '早期审批任务，现行业务待办由 Flowable 管理';

ALTER TABLE oa_approval_history
  COMMENT = '早期审批操作记录',
  MODIFY COLUMN actor_id BIGINT NOT NULL COMMENT '办理人的员工主键，关联 org_employee.id';

ALTER TABLE sys_notification
  COMMENT = '账号接收的站内通知',
  MODIFY COLUMN recipient_id BIGINT NOT NULL COMMENT '通知接收人的登录账号主键，关联 sys_user.id';

ALTER TABLE sys_auth_session
  COMMENT = '可独立撤销的登录会话',
  MODIFY COLUMN previous_refresh_hash BINARY(32) NULL COMMENT '上一次轮换前的刷新凭证摘要，用于校验重试',
  MODIFY COLUMN refresh_hash BINARY(32) NOT NULL COMMENT '当前刷新凭证的摘要',
  MODIFY COLUMN rotated_at DATETIME(3) NULL COMMENT '最近一次刷新凭证轮换时间，用于判断旧凭证的重试窗口',
  MODIFY COLUMN revoked_at DATETIME(3) NULL COMMENT '会话撤销时间，空表示尚未撤销';

ALTER TABLE oa_leave_event
  COMMENT = '请假审批及撤回操作记录',
  MODIFY COLUMN task_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'Flowable 任务标识，用于关联本次办理的任务',
  MODIFY COLUMN actor_id BIGINT NOT NULL COMMENT '办理人的员工主键，关联 org_employee.id';

ALTER TABLE oa_business_trip
  COMMENT = '出差申请及流程关联',
  MODIFY COLUMN request_id CHAR(36) NOT NULL COMMENT '客户端请求标识；同一申请人重试同一次提交时复用',
  MODIFY COLUMN request_fingerprint BINARY(32) NOT NULL COMMENT '请求内容摘要，用于识别同一请求标识下的内容变更',
  MODIFY COLUMN process_instance_id VARCHAR(64) NULL COMMENT 'Flowable 流程实例标识，用于关联任务和引擎历史';

ALTER TABLE oa_business_trip_event
  COMMENT = '出差审批及撤回操作记录',
  MODIFY COLUMN task_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'Flowable 任务标识，用于关联本次办理的任务',
  MODIFY COLUMN actor_id BIGINT NOT NULL COMMENT '办理人的员工主键，关联 org_employee.id';

ALTER TABLE oa_travel_expense_draft
  COMMENT = '差旅报销申请及草稿信息',
  MODIFY COLUMN request_id CHAR(36) NULL COMMENT '客户端请求标识；同一申请人重试同一次提交时复用',
  MODIFY COLUMN request_fingerprint BINARY(32) NULL COMMENT '请求内容摘要，用于识别同一请求标识下的内容变更';

ALTER TABLE oa_travel_expense_attachment
  COMMENT = '报销附件元数据，文件内容保存在附件目录';
