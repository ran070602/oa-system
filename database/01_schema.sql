-- Fresh local installation only. Stop on the first error.
CREATE DATABASE oa_demo CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE oa_demo;
SET NAMES utf8mb4;

CREATE TABLE sys_user (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  login_name VARCHAR(80) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE CHECK (enabled IN (0,1))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE org_department (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  dept_code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  parent_id BIGINT,
  manager_id BIGINT,
  FOREIGN KEY (parent_id) REFERENCES org_department(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE org_position (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  position_code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE org_employee (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  employee_no VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  department_id BIGINT NOT NULL,
  position_id BIGINT,
  user_id BIGINT UNIQUE,
  employment_status ENUM('ACTIVE','LEFT') NOT NULL,
  FOREIGN KEY (department_id) REFERENCES org_department(id),
  FOREIGN KEY (position_id) REFERENCES org_position(id),
  FOREIGN KEY (user_id) REFERENCES sys_user(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

ALTER TABLE org_department ADD FOREIGN KEY (manager_id) REFERENCES org_employee(id);

CREATE TABLE sys_role (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  role_code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sys_permission (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  permission_code VARCHAR(80) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sys_user_role (
  user_id BIGINT NOT NULL,
  role_id BIGINT NOT NULL,
  PRIMARY KEY (user_id, role_id),
  FOREIGN KEY (user_id) REFERENCES sys_user(id),
  FOREIGN KEY (role_id) REFERENCES sys_role(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sys_role_permission (
  role_id BIGINT NOT NULL,
  permission_id BIGINT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  FOREIGN KEY (role_id) REFERENCES sys_role(id),
  FOREIGN KEY (permission_id) REFERENCES sys_permission(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE oa_leave_application (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  applicant_id BIGINT NOT NULL,
  start_at DATETIME(3) NOT NULL,
  end_at DATETIME(3) NOT NULL,
  reason TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CHECK (end_at > start_at),
  INDEX (applicant_id, created_at),
  FOREIGN KEY (applicant_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE oa_approval_instance (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  business_type VARCHAR(40) NOT NULL,
  business_id BIGINT NOT NULL,
  status ENUM('PENDING','APPROVED','REJECTED','WITHDRAWN') NOT NULL DEFAULT 'PENDING',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE (business_type, business_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE oa_approval_task (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  instance_id BIGINT NOT NULL UNIQUE,
  approver_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (approver_id, created_at),
  FOREIGN KEY (instance_id) REFERENCES oa_approval_instance(id),
  FOREIGN KEY (approver_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE oa_approval_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  instance_id BIGINT NOT NULL,
  actor_id BIGINT NOT NULL,
  action ENUM('SUBMIT','APPROVE','REJECT','WITHDRAW') NOT NULL,
  comment_text TEXT,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (instance_id, created_at, id),
  FOREIGN KEY (instance_id) REFERENCES oa_approval_instance(id),
  FOREIGN KEY (actor_id) REFERENCES org_employee(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE sys_notification (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  recipient_id BIGINT NOT NULL,
  instance_id BIGINT,
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  read_at DATETIME(3),
  INDEX (recipient_id, read_at, created_at),
  FOREIGN KEY (recipient_id) REFERENCES sys_user(id),
  FOREIGN KEY (instance_id) REFERENCES oa_approval_instance(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TRIGGER history_no_update BEFORE UPDATE ON oa_approval_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Approval history is append-only';
CREATE TRIGGER history_no_delete BEFORE DELETE ON oa_approval_history
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Approval history is append-only';
