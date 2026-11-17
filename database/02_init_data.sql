-- Run once on the empty demo schema, in one connection with stop-on-error.
-- 仅用于本机测试数据。
USE oa_auth_test;
SET NAMES utf8mb4;
START TRANSACTION;
INSERT INTO sys_user (id,login_name,password_hash,enabled) VALUES
(1,'demo.director','DEV_TEST_PLACEHOLDER_NO_LOGIN',1),
(2,'demo.techlead','DEV_TEST_PLACEHOLDER_NO_LOGIN',1),
(3,'demo.engineer','DEV_TEST_PLACEHOLDER_NO_LOGIN',1),
(4,'demo.unassigned','DEV_TEST_PLACEHOLDER_NO_LOGIN',1);
INSERT INTO org_department (id,dept_code,name,parent_id) VALUES
(1,'HQ','演示公司',NULL),(2,'TECH','技术部',1),(3,'NEW','筹备部',1);
INSERT INTO org_position (id,position_code,name) VALUES
(1,'LEAD','负责人'),(2,'STAFF','职员');
INSERT INTO org_employee (id,employee_no,name,department_id,position_id,user_id,employment_status) VALUES
(1,'E001','总部负责人',1,1,1,'ACTIVE'),(2,'E002','技术部负责人',2,1,2,'ACTIVE'),
(3,'E003','技术部员工',2,2,3,'ACTIVE'),(4,'E004','筹备部员工',3,2,4,'ACTIVE');
UPDATE org_department SET manager_id=1 WHERE id=1;
UPDATE org_department SET manager_id=2 WHERE id=2;
INSERT INTO sys_role (id,role_code,name) VALUES (1,'EMPLOYEE','员工'),(2,'APPROVER','审批人');
INSERT INTO sys_permission (id,permission_code,name) VALUES
(1,'leave.submit','提交请假'),(2,'leave.withdraw','撤回本人申请'),(3,'leave.decide','处理分配给本人的审批');
INSERT INTO sys_role_permission (role_id,permission_id) VALUES (1,1),(1,2),(2,3);
INSERT INTO sys_user_role (user_id,role_id) VALUES (1,1),(2,1),(3,1),(4,1),(1,2),(2,2);
COMMIT;
