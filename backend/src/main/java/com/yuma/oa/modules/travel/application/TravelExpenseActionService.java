package com.yuma.oa.modules.travel.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;

import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 差旅报销的办理与撤回。审批链是**单级**的：只有一级审批（部门负责人），
 * 因此一级审批完成即为终节点；流程结束前可撤回，撤回后当前待办随流程实例一起消失。
 */
@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseActionService {
    private final JdbcTemplate jdbc;
    private final RuntimeService runtime;
    private final TaskService tasks;

    /** 核对当前任务归属后，在同一事务内记录审批事件并推进流程。 */
    @Transactional
    public void complete(String taskId, long actorId, String actorNo, String actorName, String action, String comment) {
        if (!"APPROVE".equals(action) && !"REJECT".equals(action)) throw invalid("action");
        if (comment != null && comment.codePointCount(0, comment.length()) > 500) throw invalid("comment");
        if ("REJECT".equals(action) && (comment == null || comment.codePoints().allMatch(c -> Character.isWhitespace(c) || Character.isSpaceChar(c)))) throw invalid("comment");
        var task = tasks.createTaskQuery().taskId(taskId).singleResult();
        if (task == null) { alreadyHandledOrForbidden(taskId, actorId); return; }
        if (!actorNo.equals(task.getAssignee())) throw forbidden();
        var ids = jdbc.query("SELECT id FROM oa_travel_expense_draft WHERE process_instance_id=? FOR UPDATE", (rs, n) -> rs.getLong(1), task.getProcessInstanceId());
        if (ids.isEmpty()) throw forbidden();
        // 锁读任务行：上面已经固定了本事务快照（MySQL REPEATABLE READ），普通重查仍会看到被并发撤回或办理掉的任务，
        // 随后写引擎表会因外键失败返回 500，而不是约定的 409。锁读能看到最新已提交行，且上面的申请行锁让两条路径按同一顺序串行。
        var liveAssignee = jdbc.query("SELECT ASSIGNEE_ FROM ACT_RU_TASK WHERE ID_=? FOR UPDATE",
                (rs, n) -> rs.getString(1), taskId);
        if (liveAssignee.isEmpty()) { alreadyHandledOrForbidden(taskId, actorId); return; }
        if (!actorNo.equals(liveAssignee.getFirst())) throw forbidden();
        jdbc.update("INSERT INTO oa_travel_expense_event(application_id,actor_id,actor_name,action,task_id,node_name,comment_text) VALUES(?,?,?,?,?,?,?)",
                ids.getFirst(), actorId, actorName, action, taskId, task.getName(), comment);
        String processId = task.getProcessInstanceId();
        if ("REJECT".equals(action)) {
            runtime.setVariable(processId, "leaveOutcome", "REJECTED");
            runtime.deleteProcessInstance(processId, "REJECTED");
        } else {
            boolean finalTask = "secondApproval".equals(task.getTaskDefinitionKey()) || runtime.getVariable(processId, "secondApprover") == null;
            if (finalTask) runtime.setVariable(processId, "leaveOutcome", "APPROVED");
            tasks.complete(taskId);
        }
    }

    /** 锁定申请后校验申请人身份和流程状态，再撤回流程。 */
    @Transactional
    public void withdraw(long applicationId, long actorId, String actorName) {
        var rows = jdbc.query("SELECT applicant_id,process_instance_id FROM oa_travel_expense_draft WHERE id=? FOR UPDATE", (rs, n) -> new Object[]{rs.getLong(1), rs.getString(2)}, applicationId);
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND, "报销单不存在");
        var row = rows.getFirst();
        if ((long)row[0] != actorId) throw forbidden();
        String processId = (String)row[1];
        if (processId == null || runtime.createProcessInstanceQuery().processInstanceId(processId).count() == 0) throw new BusinessException(ErrorCode.APPLICATION_STATE_CHANGED);
        jdbc.update("INSERT INTO oa_travel_expense_event(application_id,actor_id,actor_name,action) VALUES(?,?,?,'WITHDRAW')", applicationId, actorId, actorName);
        runtime.setVariable(processId, "leaveOutcome", "WITHDRAWN");
        runtime.deleteProcessInstance(processId, "WITHDRAWN");
    }

    /** 按审批历史区分本人已处理的任务与不可办理的任务。 */
    private void alreadyHandledOrForbidden(String taskId, long actorId) {
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM oa_travel_expense_event WHERE task_id=? AND actor_id=?", Long.class, taskId, actorId);
        if (count != null && count > 0) throw new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED);
        Long assigned = jdbc.queryForObject("SELECT COUNT(*) FROM ACT_HI_TASKINST t JOIN oa_travel_expense_draft a ON a.process_instance_id=t.PROC_INST_ID_ JOIN org_employee e ON e.employee_no=t.ASSIGNEE_ WHERE t.ID_=? AND e.id=?", Long.class, taskId, actorId);
        if (assigned != null && assigned > 0) throw new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED);
        throw forbidden();
    }
    /** 构造无权执行业务操作的错误。 */
    private BusinessException forbidden() { return new BusinessException(ErrorCode.FORBIDDEN); }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field, "请检查字段")); }
}
