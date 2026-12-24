-- 仅用于本机测试数据。
USE oa_auth_test;
WITH expected(name) AS (
 SELECT 'sys_user' UNION ALL SELECT 'org_employee' UNION ALL SELECT 'org_department'
 UNION ALL SELECT 'org_position' UNION ALL SELECT 'sys_role' UNION ALL SELECT 'sys_permission'
 UNION ALL SELECT 'sys_user_role' UNION ALL SELECT 'sys_role_permission' UNION ALL SELECT 'oa_leave_application'
 UNION ALL SELECT 'oa_approval_instance' UNION ALL SELECT 'oa_approval_task'
 UNION ALL SELECT 'oa_approval_history' UNION ALL SELECT 'sys_notification'
)
SELECT name, IF(t.table_name IS NULL,'MISSING','OK') AS result FROM expected
LEFT JOIN information_schema.tables t ON t.table_schema=DATABASE() AND t.table_name=name AND t.table_type='BASE TABLE';

SELECT e.employee_no,e.name,d.dept_code FROM org_employee e JOIN org_department d ON d.id=e.department_id;
SELECT d.dept_code,e.employee_no AS manager FROM org_department d LEFT JOIN org_employee e ON e.id=d.manager_id;

-- Fixture CYCLE overlays a self-loop on HQ and makes its manager invalid, in this query only.
WITH RECURSIVE cases(label,applicant,expected) AS (
 SELECT 'STAFF','E003','E002' UNION ALL SELECT 'LEAD','E002','E001'
 UNION ALL SELECT 'ROOT','E001',NULL UNION ALL SELECT 'NO_LOCAL','E004',NULL
 UNION ALL SELECT 'CYCLE','E002',NULL
), walk AS (
 SELECT c.label,e.id AS applicant_id,d.id,d.parent_id,d.manager_id,
        (d.manager_id <=> e.id) AS climb, JSON_ARRAY(d.id) AS visited
 FROM cases c JOIN org_employee e ON e.employee_no=c.applicant JOIN org_department d ON d.id=e.department_id
 UNION ALL
 SELECT w.label,w.applicant_id,p.id,
        IF(w.label='CYCLE' AND p.dept_code='HQ',p.id,p.parent_id),
        IF(w.label='CYCLE' AND p.dept_code='HQ',NULL,p.manager_id),w.climb,
        JSON_ARRAY_APPEND(w.visited,'$',p.id)
 FROM walk w JOIN org_department p ON p.id=w.parent_id
 WHERE w.climb=1 AND JSON_CONTAINS(w.visited,JSON_ARRAY(p.id))=0
), ranked AS (
 SELECT w.label,m.employee_no,ROW_NUMBER() OVER(PARTITION BY w.label ORDER BY JSON_LENGTH(w.visited)) AS seq
 FROM walk w JOIN org_employee m ON m.id=w.manager_id AND m.id<>w.applicant_id AND m.employment_status='ACTIVE'
 JOIN sys_user u ON u.id=m.user_id AND u.enabled=1
)
SELECT c.label,c.applicant,c.expected,r.employee_no AS actual,
 IF(EXISTS(SELECT 1 FROM walk w WHERE w.label=c.label) AND (r.employee_no <=> c.expected),'PASS','FAIL') AS result
FROM cases c LEFT JOIN ranked r ON r.label=c.label AND r.seq=1;
