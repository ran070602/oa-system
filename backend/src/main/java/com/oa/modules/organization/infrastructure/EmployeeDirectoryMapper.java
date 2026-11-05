package com.oa.modules.organization.infrastructure;

import com.oa.modules.organization.application.EmployeeDirectory;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface EmployeeDirectoryMapper extends EmployeeDirectory {
    @Override
    @Select("""
            SELECT e.id, e.employee_no, e.name, d.dept_code, d.name AS department_name,
                   p.name AS position_name
            FROM org_employee e JOIN org_department d ON d.id = e.department_id
            LEFT JOIN org_position p ON p.id = e.position_id
            WHERE e.user_id = #{userId} AND e.employment_status = 'ACTIVE'
            """)
    Employee findActive(long userId);
}
