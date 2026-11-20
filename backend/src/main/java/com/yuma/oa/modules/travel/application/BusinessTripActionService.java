package com.yuma.oa.modules.travel.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.approval.infrastructure.flowable.FlowableTaskLockMapper;
import com.yuma.oa.modules.travel.infrastructure.BusinessTripActionMapper;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class BusinessTripActionService {
    private final BusinessTripActionMapper actions;
    private final FlowableTaskLockMapper taskLocks;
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
        var ids = actions.lockForProcess(task.getProcessInstanceId());
        if (ids.isEmpty()) throw forbidden();
        // 普通重查会沿用当前事务快照。持有申请行锁后再锁读任务，才能看到已提交的并发办理或撤回。
        var liveAssignee = taskLocks.lockAssignee(taskId);
        if (liveAssignee.isEmpty()) { alreadyHandledOrForbidden(taskId, actorId); return; }
        if (!actorNo.equals(liveAssignee.getFirst())) throw forbidden();
        actions.insertDecision(ids.getFirst(), actorId, actorName, action, taskId, task.getName(), comment);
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
        var row = actions.lockApplication(applicationId);
        if (row == null) throw new BusinessException(ErrorCode.NOT_FOUND, "申请不存在");
        if (row.applicantId() != actorId) throw forbidden();
        String processId = row.processInstanceId();
        if (processId == null || runtime.createProcessInstanceQuery().processInstanceId(processId).count() == 0) throw new BusinessException(ErrorCode.APPLICATION_STATE_CHANGED);
        actions.insertWithdrawal(applicationId, actorId, actorName);
        runtime.setVariable(processId, "leaveOutcome", "WITHDRAWN");
        runtime.deleteProcessInstance(processId, "WITHDRAWN");
    }

    /** 按审批历史区分本人已处理的任务与不可办理的任务。 */
    private void alreadyHandledOrForbidden(String taskId, long actorId) {
        if (actions.countDecisions(taskId, actorId) > 0) throw new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED);
        if (actions.countHistoricalAssignments(taskId, actorId) > 0) throw new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED);
        throw forbidden();
    }
    /** 构造无权执行业务操作的错误。 */
    private BusinessException forbidden() { return new BusinessException(ErrorCode.FORBIDDEN); }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field, "请检查字段")); }
}
