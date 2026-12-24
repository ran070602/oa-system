-- 仅为隔离演示库中的两位财务复核人授予已有 APPROVER 角色。
-- 不修改密码/组织关系，不创建数据库，不影响其他员工；重复执行不重复写入。
-- 正式部署由管理员审核实际复核人员后使用现有 RBAC 配置，不照搬演示工号。
USE oa_auth_test;
CREATE TEMPORARY TABLE IF NOT EXISTS oa_reviewer_guard (bad INT NOT NULL CHECK (bad = 0));
START TRANSACTION;
INSERT INTO oa_reviewer_guard SELECT 1 WHERE DATABASE() <> 'oa_auth_test';
INSERT INTO oa_reviewer_guard SELECT 1 WHERE
  (SELECT COUNT(*) FROM org_employee e JOIN org_department d ON d.id=e.department_id
   JOIN sys_user u ON u.id=e.user_id
   WHERE e.employee_no IN ('E013','E014') AND d.dept_code='FIN'
   AND e.employment_status='ACTIVE' AND u.enabled=1) <> 2;
INSERT INTO oa_reviewer_guard SELECT 1 WHERE
  (SELECT COUNT(*) FROM sys_role r JOIN sys_role_permission rp ON rp.role_id=r.id
   JOIN sys_permission p ON p.id=rp.permission_id
   WHERE r.role_code='APPROVER' AND p.permission_code='leave.decide') <> 1;
INSERT INTO sys_user_role(user_id,role_id)
SELECT e.user_id,r.id FROM org_employee e CROSS JOIN sys_role r
WHERE e.employee_no IN ('E013','E014') AND r.role_code='APPROVER'
AND NOT EXISTS (SELECT 1 FROM sys_user_role ur WHERE ur.user_id=e.user_id AND ur.role_id=r.id);
COMMIT;
SELECT e.employee_no,r.role_code FROM org_employee e JOIN sys_user_role ur ON ur.user_id=e.user_id
JOIN sys_role r ON r.id=ur.role_id WHERE e.employee_no IN ('E013','E014') ORDER BY e.employee_no,r.role_code;
