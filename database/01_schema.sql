-- 正式业务库首次建库；已有库使用增量迁移。遇错停止。
CREATE DATABASE oa_system CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE oa_system;
SET NAMES utf8mb4;

CREATE TABLE sys_user (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  login_name VARCHAR(80) NOT NULL COMMENT '登录账号名' UNIQUE,
  password_hash VARCHAR(255) NOT NULL COMMENT '密码哈希；不存储明文密码',
  enabled BOOLEAN NOT NULL DEFAULT TRUE COMMENT '账号是否启用：1 启用，0 禁用' CHECK (enabled IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='登录账号';

CREATE TABLE org_department (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  dept_code VARCHAR(64) NOT NULL COMMENT '部门编码' UNIQUE,
  name VARCHAR(100) NOT NULL COMMENT '名称',
  parent_id BIGINT COMMENT '上级部门 ID，关联 org_department.id；空表示无上级',
  manager_id BIGINT COMMENT '部门负责人员工 ID，关联 org_employee.id',
  FOREIGN KEY (parent_id) REFERENCES org_department(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='部门及上下级关系';

CREATE TABLE org_position (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  position_code VARCHAR(64) NOT NULL COMMENT '岗位编码' UNIQUE,
  name VARCHAR(100) NOT NULL COMMENT '名称'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='岗位字典';

CREATE TABLE org_employee (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  employee_no VARCHAR(64) NOT NULL COMMENT '员工编号；Flowable 使用该编号标识办理人' UNIQUE,
  name VARCHAR(100) NOT NULL COMMENT '员工姓名',
  department_id BIGINT NOT NULL COMMENT '所属部门 ID，关联 org_department.id',
  position_id BIGINT COMMENT '岗位 ID，关联 org_position.id；空表示未分配',
  user_id BIGINT COMMENT '登录账号 ID，关联 sys_user.id；空表示未关联账号' UNIQUE,
  employment_status ENUM('ACTIVE','LEFT') NOT NULL COMMENT '在职状态：ACTIVE 在职，LEFT 离职',
  FOREIGN KEY (department_id) REFERENCES org_department(id),
  FOREIGN KEY (position_id) REFERENCES org_position(id),
  FOREIGN KEY (user_id) REFERENCES sys_user(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='员工及组织归属';

ALTER TABLE org_department ADD FOREIGN KEY (manager_id) REFERENCES org_employee(id);

CREATE TABLE sys_role (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  role_code VARCHAR(64) NOT NULL COMMENT '角色编码' UNIQUE,
  name VARCHAR(100) NOT NULL COMMENT '名称'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='角色字典';

CREATE TABLE sys_permission (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  permission_code VARCHAR(80) NOT NULL COMMENT '权限点编码' UNIQUE,
  name VARCHAR(100) NOT NULL COMMENT '名称'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='权限点字典';

CREATE TABLE sys_user_role (
  user_id BIGINT NOT NULL COMMENT '登录账号 ID，关联 sys_user.id',
  role_id BIGINT NOT NULL COMMENT '角色 ID，关联 sys_role.id',
  PRIMARY KEY (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES sys_user(id),
  FOREIGN KEY (role_id) REFERENCES sys_role(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='登录账号与角色关联';

CREATE TABLE sys_role_permission (
  role_id BIGINT NOT NULL COMMENT '角色 ID，关联 sys_role.id',
  permission_id BIGINT NOT NULL COMMENT '权限点 ID，关联 sys_permission.id',
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES sys_role(id),
  FOREIGN KEY (permission_id) REFERENCES sys_permission(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='角色与权限点关联';

CREATE TABLE oa_leave_application (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  applicant_id BIGINT NOT NULL COMMENT '申请人员工 ID，关联 org_employee.id',
  start_at DATETIME(3) NOT NULL COMMENT '申请开始时间，北京时间，精确到毫秒',
  end_at DATETIME(3) NOT NULL COMMENT '申请结束时间，北京时间，精确到毫秒',
  reason TEXT NOT NULL COMMENT '请假原因',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  CHECK (end_at > start_at),
  INDEX (applicant_id, created_at),
  FOREIGN KEY (applicant_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='请假申请及 Flowable 流程关联';

CREATE TABLE oa_approval_instance (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  business_type VARCHAR(40) NOT NULL COMMENT '业务类型编码',
  business_id BIGINT NOT NULL COMMENT '业务单据主键，与 business_type 一起定位单据',
  status ENUM('PENDING','APPROVED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'PENDING' COMMENT '历史审批状态：PENDING 待审批，APPROVED 已通过，REJECTED 已拒绝，WITHDRAWN 已撤回',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  UNIQUE (business_type, business_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='历史版本审批实例；当前业务流程状态由 Flowable 管理';

CREATE TABLE oa_approval_task (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  instance_id BIGINT NOT NULL COMMENT '历史 OA 审批实例 ID，关联 oa_approval_instance.id' UNIQUE,
  approver_id BIGINT NOT NULL COMMENT '审批人员工 ID，关联 org_employee.id',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  INDEX (approver_id, created_at),
  FOREIGN KEY (instance_id) REFERENCES oa_approval_instance(id),
  FOREIGN KEY (approver_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='历史版本审批任务；当前业务待办由 Flowable 管理';

CREATE TABLE oa_approval_history (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  instance_id BIGINT NOT NULL COMMENT '历史 OA 审批实例 ID，关联 oa_approval_instance.id',
  actor_id BIGINT NOT NULL COMMENT '操作人员工 ID，关联 org_employee.id',
  action ENUM('SUBMIT','APPROVE','REJECT','WITHDRAW') NOT NULL COMMENT '操作类型：SUBMIT 提交，APPROVE 同意，REJECT 拒绝，WITHDRAW 撤回',
  comment_text TEXT COMMENT '办理意见',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  INDEX (instance_id, created_at, id),
  FOREIGN KEY (instance_id) REFERENCES oa_approval_instance(id),
  FOREIGN KEY (actor_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='历史版本审批操作记录';

CREATE TABLE sys_notification (
  id BIGINT AUTO_INCREMENT COMMENT '主键' PRIMARY KEY,
  recipient_id BIGINT NOT NULL COMMENT '通知接收账号 ID，关联 sys_user.id',
  instance_id BIGINT COMMENT '历史 OA 审批实例 ID，关联 oa_approval_instance.id',
  title VARCHAR(200) NOT NULL COMMENT '通知标题',
  body TEXT NOT NULL COMMENT '通知正文',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) COMMENT '记录创建时间，精确到毫秒',
  read_at DATETIME(3) COMMENT '通知阅读时间；空表示未读',
  INDEX (recipient_id, read_at, created_at),
  FOREIGN KEY (recipient_id) REFERENCES sys_user(id),
  FOREIGN KEY (instance_id) REFERENCES oa_approval_instance(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='账号接收的站内通知';

CREATE TRIGGER history_no_update BEFORE UPDATE ON oa_approval_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Approval history is append-only';
CREATE TRIGGER history_no_delete BEFORE DELETE ON oa_approval_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Approval history is append-only';
