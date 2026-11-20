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

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class BusinessTripActionService {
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
        var ids = jdbc.query("SELECT id FROM oa_business_trip WHERE process_instance_id=? FOR UPDATE", (rs, n) -> rs.getLong(1), task.getProcessInstanceId());
        if (ids.isEmpty()) throw forbidden();
        // Re-read the task with a locking read. The queries above pinned this transaction's snapshot (MySQL
        // REPEATABLE READ), so a plain re-query would still see a task that a concurrent withdraw or approve
        // already removed and committed; writing after that fails on the engine foreign keys and returns 500
        // instead of the agreed 409. A locking read sees the latest committed row, and the application row
        // lock taken above keeps both paths serialized in the same order.
        var liveAssignee = jdbc.query("SELECT ASSIGNEE_ FROM ACT_RU_TASK WHERE ID_=? FOR UPDATE",
                (rs, n) -> rs.getString(1), taskId);
        if (liveAssignee.isEmpty()) { alreadyHandledOrForbidden(taskId, actorId); return; }
        if (!actorNo.equals(liveAssignee.getFirst())) throw forbidden();
        jdbc.update("INSERT INTO oa_business_trip_event(application_id,actor_id,actor_name,action,task_id,node_name,comment_text) VALUES(?,?,?,?,?,?,?)",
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
        var rows = jdbc.query("SELECT applicant_id,process_instance_id FROM oa_business_trip WHERE id=? FOR UPDATE", (rs, n) -> new Object[]{rs.getLong(1), rs.getString(2)}, applicationId);
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND, "申请不存在");
        var row = rows.getFirst();
        if ((long)row[0] != actorId) throw forbidden();
        String processId = (String)row[1];
        if (processId == null || runtime.createProcessInstanceQuery().processInstanceId(processId).count() == 0) throw new BusinessException(ErrorCode.APPLICATION_STATE_CHANGED);
        jdbc.update("INSERT INTO oa_business_trip_event(application_id,actor_id,actor_name,action) VALUES(?,?,?,'WITHDRAW')", applicationId, actorId, actorName);
        runtime.setVariable(processId, "leaveOutcome", "WITHDRAWN");
        runtime.deleteProcessInstance(processId, "WITHDRAWN");
    }

    /** 按审批历史区分本人已处理的任务与不可办理的任务。 */
    private void alreadyHandledOrForbidden(String taskId, long actorId) {
        Long count = jdbc.queryForObject("SELECT COUNT(*) FROM oa_business_trip_event WHERE task_id=? AND actor_id=?", Long.class, taskId, actorId);
        if (count != null && count > 0) throw new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED);
        Long assigned = jdbc.queryForObject("SELECT COUNT(*) FROM ACT_HI_TASKINST t JOIN oa_business_trip a ON a.process_instance_id=t.PROC_INST_ID_ JOIN org_employee e ON e.employee_no=t.ASSIGNEE_ WHERE t.ID_=? AND e.id=?", Long.class, taskId, actorId);
        if (assigned != null && assigned > 0) throw new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED);
        throw forbidden();
    }
    /** 构造无权执行业务操作的错误。 */
    private BusinessException forbidden() { return new BusinessException(ErrorCode.FORBIDDEN); }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field, "请检查字段")); }
}
