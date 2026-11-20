package com.yuma.oa.modules.collaboration;

import java.time.LocalDate;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface TodoMapper {
    record Todo(String source, String id, String taskId, String title, String applicantName,
                String status, LocalDate dueDate) {}

    String WORK = """
            SELECT 'WORK_TASK' AS source, CAST(w.id AS CHAR) AS id, CAST(w.id AS CHAR) AS task_id,
                   w.title, NULL AS applicant_name, w.status, w.due_date
            FROM oa_work_task w WHERE w.assignee_id=#{employee} AND w.status IN ('OPEN','IN_PROGRESS')
            """;
    String APPROVAL = """
            SELECT b.source, CAST(b.id AS CHAR) AS id, CAST(t.ID_ AS CHAR) AS task_id,
                   b.title, e.name AS applicant_name, 'PENDING' AS status, NULL AS due_date
            FROM (
              SELECT 'LEAVE' AS source, id, applicant_id, process_instance_id, '请假审批' AS title FROM oa_leave_application
              UNION ALL
              SELECT 'BUSINESS_TRIP', id, applicant_id, process_instance_id, '出差审批' FROM oa_business_trip
              UNION ALL
              SELECT 'TRAVEL_EXPENSE', id, applicant_id, process_instance_id, '差旅报销审批' FROM oa_travel_expense_draft
            ) b
            JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=b.process_instance_id
            JOIN ACT_HI_PROCINST h ON h.PROC_INST_ID_=b.process_instance_id
            JOIN org_employee e ON e.id=b.applicant_id
            WHERE t.ASSIGNEE_=#{employeeNo}
            """;
    String ROWS = """
            <choose>
              <when test="work and approval">
            """ + WORK + " UNION ALL " + APPROVAL + """
              </when>
              <when test="approval">
            """ + APPROVAL + """
              </when>
              <otherwise>
            """ + WORK + """
              </otherwise>
            </choose>
            """;

    @Select("<script>SELECT * FROM (" + ROWS + ") todo ORDER BY source, LENGTH(id) DESC, id DESC, task_id DESC LIMIT #{size} OFFSET #{offset}</script>")
    List<Todo> list(long employee, String employeeNo, boolean work, boolean approval, int size, long offset);

    @Select("<script>SELECT COUNT(*) FROM (" + ROWS + ") todo</script>")
    long count(long employee, String employeeNo, boolean work, boolean approval);
}
