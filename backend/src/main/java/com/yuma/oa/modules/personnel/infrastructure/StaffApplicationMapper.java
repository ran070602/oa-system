package com.yuma.oa.modules.personnel.infrastructure;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.yuma.oa.modules.approval.infrastructure.ApprovalQueryRows;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface StaffApplicationMapper extends BaseMapper<StaffApplicationInsert> {
    record Previous(long id, byte[] requestFingerprint, LocalDateTime createdAt) {}
    record Employee(long id, LocalDate hireDate) {}
    record Application(long id, long applicantId, String businessType, String processInstanceId) {}
    record Row(long id, long applicantId, String applicantName, String departmentName, String businessType,
            String overtimeType, LocalDateTime startAt, LocalDateTime endAt, LocalDate effectiveDate,
            String reason, String workSummary, String handoverPlan, LocalDateTime createdAt,
            String taskId, String nodeKey, String nodeName, String assignee, String assigneeName, String outcome) {}

    @Select("SELECT id,request_fingerprint,created_at FROM oa_staff_application WHERE applicant_id=#{employeeId} AND business_type=#{type} AND request_id=#{requestId}")
    Previous previous(long employeeId, String type, String requestId);

    @Select("SELECT e.id,e.hire_date FROM org_employee e JOIN sys_user u ON u.id=e.user_id WHERE e.id=#{id} AND e.employment_status='ACTIVE' AND u.enabled=1")
    Employee activeEmployee(long id);

    @Update("UPDATE oa_staff_application SET process_instance_id=#{processId} WHERE id=#{id} AND process_instance_id IS NULL")
    int link(long id, String processId);

    @Select("SELECT created_at FROM oa_staff_application WHERE id=#{id}")
    LocalDateTime createdAt(long id);

    // 员工锁串行化同一人的提交。结果不明确时保守占用，避免重复的人事申请或重叠加班。
    @Select("""
        <script>
        SELECT COUNT(*) FROM oa_staff_application a
        WHERE a.applicant_id=#{employeeId} AND a.business_type=#{type}
        AND NOT EXISTS (SELECT 1 FROM ACT_HI_VARINST v WHERE v.PROC_INST_ID_=a.process_instance_id
          AND v.NAME_='leaveOutcome' AND v.TEXT_ IN ('REJECTED','WITHDRAWN'))
        <if test="start != null">AND a.start_at &lt; #{end} AND a.end_at &gt; #{start}</if>
        </script>
        """)
    long occupied(long employeeId, String type, LocalDateTime start, LocalDateTime end);

    @Select("SELECT id,applicant_id,business_type,process_instance_id FROM oa_staff_application WHERE id=#{id} AND business_type=#{type} FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    Application lock(long id, String type);

    @Select("SELECT id FROM oa_staff_application WHERE process_instance_id=#{processId} AND business_type=#{type}")
    Long forProcess(String processId, String type);

    @Insert("""
        INSERT INTO oa_staff_application_event(application_id,actor_id,actor_name,action,task_id,node_name,comment_text)
        VALUES(#{applicationId},#{actorId},#{actorName},#{action},#{taskId},#{nodeName},#{comment})
        """)
    int event(long applicationId, long actorId, String actorName, String action, String taskId, String nodeName, String comment);

    @Select("""
        SELECT COUNT(*) FROM ACT_HI_TASKINST t JOIN oa_staff_application a ON a.process_instance_id=t.PROC_INST_ID_
        WHERE t.ID_=#{taskId} AND t.ASSIGNEE_=#{actorNo} AND a.business_type=#{type}
        """)
    long historicalAssignment(String taskId, String actorNo, String type);

    String FROM = """
        FROM oa_staff_application a
        JOIN org_employee e ON e.id=a.applicant_id
        JOIN org_department d ON d.id=e.department_id
        LEFT JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id
        LEFT JOIN org_employee assignee ON assignee.employee_no=t.ASSIGNEE_
        LEFT JOIN ACT_HI_VARINST v ON v.PROC_INST_ID_=a.process_instance_id AND v.NAME_='leaveOutcome'
        """;
    String SCOPE = """
        WHERE a.business_type=#{type}
        <if test="employeeId != null">AND a.applicant_id=#{employeeId}</if>
        <if test="employeeNo != null">AND t.ASSIGNEE_=#{employeeNo}</if>
        <if test="id != null">AND a.id=#{id}</if>
        """;
    @Select("<script>SELECT COUNT(*) " + FROM + SCOPE + "</script>")
    long count(String type, Long employeeId, String employeeNo, Long id);

    @Select("""
        <script>SELECT a.id,a.applicant_id,e.name AS applicant_name,d.name AS department_name,a.business_type,
        a.overtime_type,a.start_at,a.end_at,a.effective_date,a.reason,a.work_summary,a.handover_plan,a.created_at,
        t.ID_ AS task_id,t.TASK_DEF_KEY_ AS node_key,t.NAME_ AS node_name,t.ASSIGNEE_ AS assignee,
        assignee.name AS assignee_name,v.TEXT_ AS outcome
        """ + FROM + SCOPE + " ORDER BY a.created_at DESC,a.id DESC LIMIT #{size} OFFSET #{offset}</script>")
    List<Row> rows(String type, Long employeeId, String employeeNo, Long id, int size, long offset);

    @Select("SELECT COUNT(*) FROM oa_staff_application_event WHERE application_id=#{id} AND actor_id=#{actorId} AND action IN ('APPROVE','REJECT')")
    long handled(long id, long actorId);

    @Select("SELECT action,actor_name,node_name,occurred_at,comment_text AS comment FROM oa_staff_application_event WHERE application_id=#{id} ORDER BY occurred_at,id")
    List<ApprovalQueryRows.Event> history(long id);

    @Select("""
        SELECT COUNT(*) FROM oa_staff_application_event e JOIN oa_staff_application a ON a.id=e.application_id
        WHERE e.actor_id=#{actorId} AND a.business_type=#{type} AND e.action IN ('APPROVE','REJECT')
        """)
    long countDone(String type, long actorId);

    @Select("""
        SELECT e.application_id,e.task_id,e.action,e.occurred_at,e.comment_text AS comment
        FROM oa_staff_application_event e JOIN oa_staff_application a ON a.id=e.application_id
        WHERE e.actor_id=#{actorId} AND a.business_type=#{type} AND e.action IN ('APPROVE','REJECT')
        ORDER BY e.occurred_at DESC,e.id DESC LIMIT #{size} OFFSET #{offset}
        """)
    List<ApprovalQueryRows.Handled> done(String type, long actorId, int size, long offset);
}
