package com.yuma.oa.modules.organization.infrastructure;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface LeaveApproverMapper {
    record Department(long id, Long parentId, Long managerId) {}
    record Employee(long id, String employeeNo, String name, boolean active) {}

    @Select("SELECT department_id FROM org_employee WHERE id = #{employeeId}")
    Long departmentId(long employeeId);

    @Select("SELECT id, parent_id AS parentId, manager_id AS managerId FROM org_department WHERE id = #{id}")
    Department department(long id);

    @Select("""
            SELECT e.id, e.employee_no AS employeeNo, e.name,
                   (e.employment_status = 'ACTIVE' AND COALESCE(u.enabled, 0) = 1) AS active
            FROM org_employee e LEFT JOIN sys_user u ON u.id = e.user_id WHERE e.id = #{id}
            """)
    Employee employee(long id);
}
