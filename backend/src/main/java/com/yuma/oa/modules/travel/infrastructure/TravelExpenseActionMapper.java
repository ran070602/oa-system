package com.yuma.oa.modules.travel.infrastructure;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Options;

@Mapper
public interface TravelExpenseActionMapper {
    record Application(long applicantId, String processInstanceId) {}

    /** 按流程锁定业务记录，和撤回操作使用同一把业务行锁。 */
    @Select("SELECT id FROM oa_travel_expense_draft WHERE process_instance_id=#{processId} FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    List<Long> lockForProcess(String processId);

    /** 锁定业务记录并读取申请人及流程引用。 */
    @Select("SELECT applicant_id,process_instance_id FROM oa_travel_expense_draft WHERE id=#{id} FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    Application lockApplication(long id);

    /** 记录当前操作人的审批决定和引擎任务信息。 */
    @Insert("""
            INSERT INTO oa_travel_expense_event(application_id,actor_id,actor_name,action,task_id,node_name,comment_text)
            VALUES(#{applicationId},#{actorId},#{actorName},#{action},#{taskId},#{nodeName},#{comment})
            """)
    int insertDecision(long applicationId, long actorId, String actorName, String action,
                       String taskId, String nodeName, String comment);

    /** 记录申请人撤回业务单据。 */
    @Insert("INSERT INTO oa_travel_expense_event(application_id,actor_id,actor_name,action) VALUES(#{applicationId},#{actorId},#{actorName},'WITHDRAW')")
    int insertWithdrawal(long applicationId, long actorId, String actorName);

    /** 查询当前操作人是否已办理此任务。 */
    @Select("SELECT COUNT(*) FROM oa_travel_expense_event WHERE task_id=#{taskId} AND actor_id=#{actorId}")
    long countDecisions(String taskId, long actorId);

    /** 查询任务消失前当前操作人是否为历史受理人。 */
    @Select("""
            SELECT COUNT(*) FROM ACT_HI_TASKINST t
            JOIN oa_travel_expense_draft a ON a.process_instance_id=t.PROC_INST_ID_
            JOIN org_employee e ON e.employee_no=t.ASSIGNEE_
            WHERE t.ID_=#{taskId} AND e.id=#{actorId}
            """)
    long countHistoricalAssignments(String taskId, long actorId);
}
