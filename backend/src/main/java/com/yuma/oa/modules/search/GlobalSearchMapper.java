package com.yuma.oa.modules.search;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface GlobalSearchMapper {
    record Hit(String type, String id, String title, String subtitle) {}

    String SOURCES = """
            <trim suffixOverrides="UNION ALL">
              <if test="type == null or type == 'EMPLOYEE'">
                SELECT 'EMPLOYEE' AS type, e.id, e.name AS title, CONCAT(e.employee_no, ' · ', d.name) AS subtitle
                FROM org_employee e JOIN org_department d ON d.id=e.department_id
                WHERE e.employment_status='ACTIVE' AND (INSTR(e.name,#{keyword}) > 0 OR INSTR(e.employee_no,#{keyword}) > 0)
                UNION ALL
              </if>
              <if test="type == null or type == 'WORK_TASK'">
                SELECT 'WORK_TASK' AS type, id, title, status AS subtitle FROM oa_work_task
                WHERE (creator_id=#{employee} OR assignee_id=#{employee}) AND INSTR(title,#{keyword}) > 0
                UNION ALL
              </if>
              <if test="type == null or type == 'SCHEDULE'">
                SELECT 'SCHEDULE' AS type, id, title, DATE_FORMAT(start_at,'%Y-%m-%d %H:%i') AS subtitle FROM oa_personal_schedule
                WHERE owner_id=#{employee} AND cancelled_at IS NULL AND INSTR(title,#{keyword}) > 0
                UNION ALL
              </if>
              <if test="type == null or type == 'NOTIFICATION'">
                SELECT 'NOTIFICATION' AS type, id, title, NULL AS subtitle FROM sys_notification
                WHERE recipient_id=#{account} AND INSTR(title,#{keyword}) > 0
                UNION ALL
              </if>
            </trim>
            """;

    @Select("<script>SELECT type,CAST(id AS CHAR) AS id,title,subtitle FROM (" + SOURCES
            + ") matches_found ORDER BY matches_found.type,matches_found.id DESC LIMIT #{size} OFFSET #{offset}</script>")
    List<Hit> list(long account, long employee, String keyword, String type, int size, long offset);

    @Select("<script>SELECT COUNT(*) FROM (" + SOURCES + ") matches_found</script>")
    long count(long account, long employee, String keyword, String type);
}
