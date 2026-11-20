package com.yuma.oa.modules.travel.infrastructure;

import com.yuma.oa.modules.approval.infrastructure.ApprovalQueryRows;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface BusinessTripQueryMapper {
    String FROM = """
            FROM oa_business_trip a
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
                      String departureCity, String destinationCity,
                      LocalDateTime startAt, LocalDateTime endAt, String purpose, LocalDateTime submittedAt,
                      String taskId, String nodeKey, String nodeName, String assigneeName,
                      String outcome) {}

    /** 统计符合申请人、待办受理人或单据 ID 范围的流程投影。 */
    @Select("<script>SELECT COUNT(*) " + FROM + SCOPE + "</script>")
    long count(Long employeeId, String employeeNo, Long applicationId);

    /** 使用同一筛选条件和稳定顺序查询流程列表。 */
    @Select("""
            <script>
            SELECT a.id,a.business_type AS kind,e.id AS applicant_id,e.name AS applicant_name,d.name AS department_name,
                   a.departure_city,a.destination_city,
                   a.start_at,a.end_at,a.purpose AS purpose,a.created_at AS submitted_at,
                   t.ID_ AS task_id,t.TASK_DEF_KEY_ AS node_key,t.NAME_ AS node_name,assignee.name AS assignee_name,
                   v.TEXT_ AS outcome
            """ + FROM + SCOPE + """
            ORDER BY a.created_at DESC,a.id DESC LIMIT #{size} OFFSET #{offset}
            </script>
            """)
    List<SummaryRow> find(Long employeeId, String employeeNo, Long applicationId, int size, long offset);

    record Owner(long applicantId, BigDecimal amount, String remark) {}

    /** 读取用于权限判定的业务申请人及详情字段。 */
    @Select("SELECT applicant_id,estimated_amount AS amount,remark FROM oa_business_trip WHERE id=#{id}")
    Owner owner(long id);

    /** 查询申请当前的引擎任务及审批人。 */
    @Select("""
            SELECT t.ID_ AS task_id,t.TASK_DEF_KEY_ AS node_key,t.NAME_ AS node_name,t.ASSIGNEE_ AS assignee
            FROM oa_business_trip a JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id WHERE a.id=#{id}
            """)
    List<ApprovalQueryRows.Task> tasks(long id);

    /** 判断当前员工是否参与过该申请的办理。 */
    @Select("SELECT COUNT(*) FROM oa_business_trip_event WHERE application_id=#{id} AND actor_id=#{actorId} AND action IN ('APPROVE','REJECT')")
    long countHandled(long id, long actorId);

    /** 读取构造提交历史条目所需的申请人及提交时间。 */
    @Select("SELECT e.name,a.created_at AS occurred_at FROM oa_business_trip a JOIN org_employee e ON e.id=a.applicant_id WHERE a.id=#{id}")
    ApprovalQueryRows.Submission submission(long id);

    /** 按发生时间和主键依次查询业务事件。 */
    @Select("SELECT action,actor_name,node_name,occurred_at,comment_text AS comment FROM oa_business_trip_event WHERE application_id=#{id} ORDER BY occurred_at,id")
    List<ApprovalQueryRows.Event> history(long id);

    /** 统计当前员工的已办记录。 */
    @Select("SELECT COUNT(*) FROM oa_business_trip_event WHERE actor_id=#{actorId} AND action IN ('APPROVE','REJECT')")
    long countDecisions(long actorId);

    /** 分页读取当前员工的已办记录。 */
    @Select("""
            SELECT application_id,task_id,action,occurred_at,comment_text AS comment FROM oa_business_trip_event
            WHERE actor_id=#{actorId} AND action IN ('APPROVE','REJECT')
            ORDER BY occurred_at DESC,id DESC LIMIT #{size} OFFSET #{offset}
            """)
    List<ApprovalQueryRows.Handled> decisions(long actorId, int size, long offset);
}
