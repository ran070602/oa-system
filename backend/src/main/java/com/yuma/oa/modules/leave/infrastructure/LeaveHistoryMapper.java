package com.yuma.oa.modules.leave.infrastructure;

import com.yuma.oa.modules.approval.infrastructure.ApprovalQueryRows;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface LeaveHistoryMapper {
    /** 读取用于权限判定的业务申请人及详情字段。 */
    @Select("SELECT applicant_id FROM oa_leave_application WHERE id=#{id}")
    Long owner(long id);

    /** 查询申请当前的引擎任务及审批人。 */
    @Select("""
            SELECT t.ID_ AS task_id,t.TASK_DEF_KEY_ AS node_key,t.NAME_ AS node_name,t.ASSIGNEE_ AS assignee
            FROM oa_leave_application a JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id WHERE a.id=#{id}
            """)
    List<ApprovalQueryRows.Task> tasks(long id);

    /** 判断当前员工是否参与过该申请的办理。 */
    @Select("SELECT COUNT(*) FROM oa_leave_event WHERE application_id=#{id} AND actor_id=#{actorId} AND action IN ('APPROVE','REJECT')")
    long countHandled(long id, long actorId);

    /** 读取构造提交历史条目所需的申请人及提交时间。 */
    @Select("SELECT e.name,a.created_at AS occurred_at FROM oa_leave_application a JOIN org_employee e ON e.id=a.applicant_id WHERE a.id=#{id}")
    ApprovalQueryRows.Submission submission(long id);

    /** 按发生时间和主键依次查询业务事件。 */
    @Select("SELECT action,actor_name,node_name,occurred_at,comment_text AS comment FROM oa_leave_event WHERE application_id=#{id} ORDER BY occurred_at,id")
    List<ApprovalQueryRows.Event> history(long id);

    /** 统计当前员工的已办记录。 */
    @Select("SELECT COUNT(*) FROM oa_leave_event WHERE actor_id=#{actorId} AND action IN ('APPROVE','REJECT')")
    long countDecisions(long actorId);

    /** 分页读取当前员工的已办记录。 */
    @Select("""
            SELECT application_id,task_id,action,occurred_at,comment_text AS comment FROM oa_leave_event
            WHERE actor_id=#{actorId} AND action IN ('APPROVE','REJECT')
            ORDER BY occurred_at DESC,id DESC LIMIT #{size} OFFSET #{offset}
            """)
    List<ApprovalQueryRows.Handled> decisions(long actorId, int size, long offset);
}
