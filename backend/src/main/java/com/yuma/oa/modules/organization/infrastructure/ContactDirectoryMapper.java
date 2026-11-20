package com.yuma.oa.modules.organization.infrastructure;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface ContactDirectoryMapper {
    record Contact(long id, String employeeNo, String name, String departmentCode,
                   String departmentName, String positionName, String phone, String email) {}

    String FILTER = """
            <where> e.employment_status = 'ACTIVE'
              <if test="departmentCode != null and departmentCode != ''">AND d.dept_code = #{departmentCode}</if>
              <if test="search != null and search != ''">AND (e.name LIKE CONCAT('%', #{search}, '%')
                 OR e.employee_no LIKE CONCAT('%', #{search}, '%'))</if>
            </where>
            """;
    String FROM = " FROM org_employee e JOIN org_department d ON d.id=e.department_id LEFT JOIN org_position p ON p.id=e.position_id ";
    String COLUMNS = "SELECT e.id,e.employee_no,e.name,d.dept_code AS department_code,d.name AS department_name,p.name AS position_name,e.phone,e.email ";

    /** 查询匹配部门和搜索词的通讯录分页。 */
    @Select("<script>" + COLUMNS + FROM + FILTER + " ORDER BY e.id LIMIT #{size} OFFSET #{offset}</script>")
    List<Contact> list(@Param("departmentCode") String departmentCode, @Param("search") String search,
                       @Param("size") int size, @Param("offset") long offset);

    /** 统计同一筛选条件下的通讯录记录数。 */
    @Select("<script>SELECT COUNT(*) " + FROM + FILTER + "</script>")
    long count(@Param("departmentCode") String departmentCode, @Param("search") String search);

    /** 按员工主键读取可展示的通讯录详情。 */
    @Select(COLUMNS + FROM + " WHERE e.id=#{id} AND e.employment_status='ACTIVE'")
    Contact find(@Param("id") long id);
}
