package com.yuma.oa.modules.organization.infrastructure;

import com.yuma.oa.modules.organization.application.EmployeeDirectory;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface EmployeeDirectoryMapper extends EmployeeDirectory {
    /** 联查启用账号及其在职员工身份。 */
    @Override
    @Select("""
            SELECT e.id, e.employee_no, e.name, d.dept_code, d.name AS department_name,
                   p.name AS position_name
            FROM org_employee e JOIN org_department d ON d.id = e.department_id
            LEFT JOIN org_position p ON p.id = e.position_id
            WHERE e.user_id = #{userId} AND e.employment_status = 'ACTIVE'
            """)
    Employee findActive(long userId);

    /** 联查启用账号及其在职员工的个人与组织信息。 */
    @Override
    @Select("""
            SELECT e.employee_no, e.name, e.phone, e.email, d.dept_code AS department_code,
                   d.name AS department_name, p.name AS position_name,
                   m.employee_no AS direct_manager_employee_no, m.name AS direct_manager_name, e.hire_date
            FROM org_employee e JOIN org_department d ON d.id = e.department_id
            LEFT JOIN org_position p ON p.id = e.position_id
            LEFT JOIN org_employee m ON m.id = e.direct_manager_id AND m.employment_status = 'ACTIVE'
            WHERE e.user_id = #{userId} AND e.employment_status = 'ACTIVE'
            """)
    Profile findActiveProfile(long userId);
}
