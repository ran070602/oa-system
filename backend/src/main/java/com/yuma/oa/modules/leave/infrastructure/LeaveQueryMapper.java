package com.yuma.oa.modules.leave.infrastructure;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface LeaveQueryMapper {
    String FROM = """
            FROM oa_leave_application a
            JOIN org_employee e ON e.id=a.applicant_id
            JOIN org_department d ON d.id=e.department_id
            JOIN ACT_HI_PROCINST h ON h.PROC_INST_ID_=a.process_instance_id
            LEFT JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id
            LEFT JOIN ACT_HI_VARINST v ON v.PROC_INST_ID_=a.process_instance_id AND v.NAME_='leaveOutcome'
            LEFT JOIN org_employee assignee ON assignee.employee_no=t.ASSIGNEE_
            """;

    String SCOPE = """
            <choose>
              <when test="employeeNo != null">WHERE t.ASSIGNEE_=#{employeeNo}</when>
              <otherwise>
                WHERE <choose>
                  <when test="applicationId != null">a.id=#{applicationId}</when>
                  <otherwise>a.applicant_id=#{employeeId}</otherwise>
                </choose>
                AND (t.ID_ IS NOT NULL OR v.TEXT_ IN ('APPROVED','REJECTED','WITHDRAWN'))
              </otherwise>
            </choose>
            """;

    record SummaryRow(long id, String kind, long applicantId, String applicantName, String departmentName,
                      LocalDateTime startAt, LocalDateTime endAt, String purpose, LocalDateTime submittedAt,
                      String taskId, String nodeKey, String nodeName, String assigneeName,
                      Timestamp taskCreatedAt, String outcome) {}

    /** 统计符合申请人、待办受理人或单据 ID 范围的流程投影。 */
    @Select("<script>SELECT COUNT(*) " + FROM + SCOPE + "</script>")
    long count(Long employeeId, String employeeNo, Long applicationId);

    /** 使用同一筛选条件和稳定顺序查询流程列表。 */
    @Select("""
            <script>
            SELECT a.id,a.leave_type AS kind,e.id AS applicant_id,e.name AS applicant_name,d.name AS department_name,
                   a.start_at,a.end_at,a.reason AS purpose,a.created_at AS submitted_at,
                   t.ID_ AS task_id,t.TASK_DEF_KEY_ AS node_key,t.NAME_ AS node_name,assignee.name AS assignee_name,
                   t.CREATE_TIME_ AS task_created_at,v.TEXT_ AS outcome
            """ + FROM + SCOPE + """
            ORDER BY a.created_at DESC,a.id DESC LIMIT #{size} OFFSET #{offset}
            </script>
            """)
    List<SummaryRow> find(Long employeeId, String employeeNo, Long applicationId, int size, long offset);
}
