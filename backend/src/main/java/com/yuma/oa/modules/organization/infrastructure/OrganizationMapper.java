package com.yuma.oa.modules.organization.infrastructure;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface OrganizationMapper {
    record DepartmentRow(long id, String deptCode, String name, Long parentId,
                         String managerEmployeeNo, String managerName) {}
    record EmployeeRow(long id, String employeeNo, String name, String deptCode,
                       String departmentName, String positionName, String employmentStatus) {}

    @Select("""
            SELECT d.id,d.dept_code,d.name,d.parent_id,e.employee_no AS manager_employee_no,
                   e.name AS manager_name FROM org_department d
            LEFT JOIN org_employee e ON e.id=d.manager_id ORDER BY d.id
            """)
    List<DepartmentRow> departments();

    @Select("""
            <script>
            SELECT e.id,e.employee_no,e.name,d.dept_code,d.name AS department_name,
                   p.name AS position_name,e.employment_status
            FROM org_employee e JOIN org_department d ON d.id=e.department_id
            LEFT JOIN org_position p ON p.id=e.position_id
            <where>
            <if test="departmentCode != null and departmentCode != ''">d.dept_code=#{departmentCode}</if>
            <if test="search != null and search != ''">
              AND (e.name LIKE CONCAT('%',#{search},'%') OR e.employee_no LIKE CONCAT('%',#{search},'%'))
            </if>
            </where>
            ORDER BY e.id LIMIT #{size} OFFSET #{offset}
            </script>
            """)
    List<EmployeeRow> employees(String departmentCode, String search, int size, long offset);

    @Select("""
            <script>
            SELECT COUNT(*) FROM org_employee e JOIN org_department d ON d.id=e.department_id
            <where>
            <if test="departmentCode != null and departmentCode != ''">d.dept_code=#{departmentCode}</if>
            <if test="search != null and search != ''">
              AND (e.name LIKE CONCAT('%',#{search},'%') OR e.employee_no LIKE CONCAT('%',#{search},'%'))
            </if>
            </where>
            </script>
            """)
    long count(String departmentCode, String search);

    @Select("""
            SELECT e.id,e.employee_no,e.name,d.dept_code,d.name AS department_name,
                   p.name AS position_name,e.employment_status
            FROM org_employee e JOIN org_department d ON d.id=e.department_id
            LEFT JOIN org_position p ON p.id=e.position_id WHERE e.id=#{id}
            """)
    EmployeeRow employee(long id);
}
