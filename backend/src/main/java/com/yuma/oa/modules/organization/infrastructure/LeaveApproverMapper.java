package com.yuma.oa.modules.organization.infrastructure;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface LeaveApproverMapper {
    record Department(long id, Long parentId, Long managerId) {}
    record Employee(long id, String employeeNo, String name, boolean active) {}

    /** 查询在职申请人的部门主键。 */
    @Select("SELECT department_id FROM org_employee WHERE id = #{employeeId}")
    Long departmentId(long employeeId);

    /** 读取组织树节点、上级部门和负责人。 */
    @Select("SELECT id, parent_id AS parentId, manager_id AS managerId FROM org_department WHERE id = #{id}")
    Department department(long id);

    @Select("SELECT id, parent_id AS parentId, manager_id AS managerId FROM org_department WHERE dept_code = #{code}")
    Department departmentByCode(String code);

    @Select("SELECT id FROM org_employee WHERE employee_no = #{employeeNo} AND department_id = #{departmentId}")
    Long employeeInDepartment(String employeeNo, long departmentId);

    /** 查询审批候选人员的在职、登录及办理权限，避免生成无人可办理的任务。 */
    @Select("""
            SELECT e.id, e.employee_no AS employeeNo, e.name,
                   (e.employment_status = 'ACTIVE' AND COALESCE(u.enabled, 0) = 1
                    AND EXISTS (SELECT 1 FROM sys_user_role ur
                        JOIN sys_role_permission rp ON rp.role_id = ur.role_id
                        JOIN sys_permission p ON p.id = rp.permission_id
                        WHERE ur.user_id = u.id AND p.permission_code = 'leave.decide')) AS active
            FROM org_employee e LEFT JOIN sys_user u ON u.id = e.user_id WHERE e.id = #{id}
            """)
    Employee employee(long id);
}
