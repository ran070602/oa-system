-- Run on an existing oa_demo or an isolated schema with the V1 four-person fixture.
-- Stop on the first error. The transaction protects all DML in this file.
CREATE TEMPORARY TABLE IF NOT EXISTS oa_seed_guard (bad INT NOT NULL CHECK (bad = 0));
CREATE TEMPORARY TABLE IF NOT EXISTS oa_seed_roster (
 id BIGINT PRIMARY KEY, employee_no VARCHAR(64), name VARCHAR(100),
 department_id BIGINT, position_id BIGINT, user_id BIGINT
);
INSERT IGNORE INTO oa_seed_roster VALUES
(1,'E001','总部负责人',1,1,1),
(2,'E002','技术部负责人',2,1,2),
(3,'E003','技术部员工',2,2,3),
(4,'E004','筹备部员工',3,2,4),
(5,'E005','总部行政',1,2,5),
(6,'E006','技术部开发甲',2,2,6),
(7,'E007','技术部开发乙',2,2,7),
(8,'E008','技术部测试',2,2,8),
(9,'E009','人事部负责人',4,1,9),
(10,'E010','人事专员甲',4,3,10),
(11,'E011','人事专员乙',4,3,11),
(12,'E012','财务部负责人',5,1,12),
(13,'E013','财务专员甲',5,4,13),
(14,'E014','财务专员乙',5,4,14),
(15,'E015','筹备部员工乙',3,2,15);
START TRANSACTION;
-- Existing identities and relationships must match exactly before adding anything.
INSERT INTO oa_seed_guard SELECT 1 FROM oa_seed_roster r JOIN org_employee e
 ON e.id=r.id OR e.employee_no=r.employee_no OR e.user_id=r.user_id
 WHERE e.id<>r.id OR e.employee_no<>r.employee_no OR e.user_id<>r.user_id
 OR e.department_id<>r.department_id OR e.position_id<>r.position_id
 OR e.name<>r.name OR e.employment_status<>'ACTIVE';
INSERT INTO oa_seed_guard SELECT 1 FROM oa_seed_roster r JOIN sys_user u
 ON u.id=r.user_id OR u.login_name=CONCAT('demo.',LOWER(r.employee_no))
 WHERE u.id<>r.user_id OR (r.id>4 AND u.login_name<>CONCAT('demo.',LOWER(r.employee_no)));
INSERT INTO oa_seed_guard SELECT 1 FROM org_department WHERE (id=1 AND (dept_code<>'HQ' OR parent_id IS NOT NULL OR manager_id<>1))
 OR (id=2 AND (dept_code<>'TECH' OR parent_id<>1 OR manager_id<>2))
 OR (id=3 AND (dept_code<>'NEW' OR parent_id<>1 OR manager_id IS NOT NULL));
INSERT INTO oa_seed_guard SELECT 1 WHERE (SELECT COUNT(*) FROM org_employee WHERE id<=4)<>4
 OR (SELECT COUNT(*) FROM sys_user WHERE id<=4)<>4;
INSERT INTO oa_seed_guard SELECT 1 WHERE (SELECT COUNT(*) FROM org_employee WHERE id>15)>0
 OR (SELECT COUNT(*) FROM sys_user WHERE id>15)>0;
INSERT INTO oa_seed_guard SELECT 1 FROM org_department WHERE (id=4 AND (dept_code<>'HR' OR parent_id<>1 OR (manager_id IS NOT NULL AND manager_id<>9)))
 OR (id=5 AND (dept_code<>'FIN' OR parent_id<>1 OR (manager_id IS NOT NULL AND manager_id<>12)));
INSERT INTO oa_seed_guard SELECT 1 FROM org_position WHERE (id=3 AND position_code<>'HR_STAFF')
 OR (id=4 AND position_code<>'FIN_STAFF');
INSERT INTO oa_seed_guard SELECT 1 FROM sys_role WHERE (id=3 AND role_code<>'SYSTEM_ADMIN')
 OR (role_code='SYSTEM_ADMIN' AND id<>3);
INSERT INTO oa_seed_guard SELECT 1 FROM sys_permission WHERE (id=4 AND permission_code<>'organization.manage')
 OR (permission_code='organization.manage' AND id<>4);
INSERT INTO org_department (id,dept_code,name,parent_id) SELECT 4,'HR','人事部',1
 WHERE NOT EXISTS(SELECT 1 FROM org_department WHERE id=4);
INSERT INTO org_department (id,dept_code,name,parent_id) SELECT 5,'FIN','财务部',1
 WHERE NOT EXISTS(SELECT 1 FROM org_department WHERE id=5);
INSERT INTO org_position (id,position_code,name) SELECT 3,'HR_STAFF','人事专员'
 WHERE NOT EXISTS(SELECT 1 FROM org_position WHERE id=3);
INSERT INTO org_position (id,position_code,name) SELECT 4,'FIN_STAFF','财务专员'
 WHERE NOT EXISTS(SELECT 1 FROM org_position WHERE id=4);
INSERT INTO sys_user (id,login_name,password_hash,enabled)
 SELECT id,CONCAT('demo.',LOWER(employee_no)),'DEV_TEST_PLACEHOLDER_NO_LOGIN',1
 FROM oa_seed_roster r WHERE r.id>4 AND NOT EXISTS(SELECT 1 FROM sys_user u WHERE u.id=r.id);
INSERT INTO org_employee (id,employee_no,name,department_id,position_id,user_id,employment_status)
 SELECT id,employee_no,name,department_id,position_id,user_id,'ACTIVE'
 FROM oa_seed_roster r WHERE r.id>4 AND NOT EXISTS(SELECT 1 FROM org_employee e WHERE e.id=r.id);
UPDATE org_department SET manager_id=9 WHERE id=4 AND manager_id IS NULL;
UPDATE org_department SET manager_id=12 WHERE id=5 AND manager_id IS NULL;
INSERT INTO sys_role(id,role_code,name) SELECT 3,'SYSTEM_ADMIN','系统管理员'
 WHERE NOT EXISTS(SELECT 1 FROM sys_role WHERE role_code='SYSTEM_ADMIN');
INSERT INTO sys_permission(id,permission_code,name) SELECT 4,'organization.manage','管理组织架构'
 WHERE NOT EXISTS(SELECT 1 FROM sys_permission WHERE permission_code='organization.manage');
INSERT INTO sys_role_permission(role_id,permission_id) SELECT 3,4
 WHERE NOT EXISTS(SELECT 1 FROM sys_role_permission WHERE role_id=3 AND permission_id=4);
INSERT INTO sys_user_role(user_id,role_id)
 SELECT u.id,1 FROM sys_user u WHERE u.id BETWEEN 5 AND 15
 AND NOT EXISTS(SELECT 1 FROM sys_user_role r WHERE r.user_id=u.id AND r.role_id=1);
INSERT INTO sys_user_role(user_id,role_id)
 SELECT e.id,2 FROM org_employee e WHERE e.id IN (9,12)
 AND NOT EXISTS(SELECT 1 FROM sys_user_role r WHERE r.user_id=e.id AND r.role_id=2);
INSERT INTO sys_user_role(user_id,role_id) SELECT 1,3
 WHERE NOT EXISTS(SELECT 1 FROM sys_user_role WHERE user_id=1 AND role_id=3);
COMMIT;
SELECT d.dept_code,COUNT(*) AS employees FROM org_employee e
 JOIN org_department d ON d.id=e.department_id GROUP BY d.dept_code;
SELECT (SELECT COUNT(*) FROM org_employee) AS employees,
 (SELECT COUNT(*) FROM sys_user) AS accounts;
