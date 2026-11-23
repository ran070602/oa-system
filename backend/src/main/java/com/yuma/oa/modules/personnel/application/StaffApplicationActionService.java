package com.yuma.oa.modules.personnel.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.approval.infrastructure.flowable.FlowableTaskLockMapper;
import com.yuma.oa.modules.personnel.domain.StaffApplicationRequest;
import com.yuma.oa.modules.personnel.domain.StaffApplicationType;
import com.yuma.oa.modules.personnel.infrastructure.StaffApplicationMapper;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class StaffApplicationActionService {
    private final StaffApplicationMapper applications;
    private final FlowableTaskLockMapper taskLocks;
    private final TaskService tasks;
    private final RuntimeService runtime;

    // 三类申请共用“先申请、后任务”的锁顺序；READ_COMMITTED 保证等待锁后读取最新引擎状态。
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void complete(StaffApplicationType type, String taskId, long actorId, String actorNo, String actorName,
            String action, String comment) {
        String opinion = StaffApplicationRequest.comment(action, comment);
        var task = tasks.createTaskQuery().taskId(taskId).singleResult();
        if (task == null) throw alreadyHandled(type, taskId, actorNo);
        if (!actorNo.equals(task.getAssignee())) throw forbidden();
        Long id = applications.forProcess(task.getProcessInstanceId(), type.businessType);
        if (id == null) throw forbidden();
        var row = applications.lock(id, type.businessType);
        if (row == null) throw forbidden();
        var assignees = taskLocks.lockAssignee(taskId);
        if (assignees.isEmpty()) throw alreadyHandled(type, taskId, actorNo);
        if (!actorNo.equals(assignees.getFirst())) throw forbidden();
        applications.event(id, actorId, actorName, action, taskId, task.getName(), opinion);
        String processId = row.processInstanceId();
        if ("REJECT".equals(action)) {
            runtime.setVariable(processId, "leaveOutcome", "REJECTED");
            runtime.deleteProcessInstance(processId, "REJECTED");
        } else {
            boolean finalTask = "secondApproval".equals(task.getTaskDefinitionKey()) || runtime.getVariable(processId, "secondApprover") == null;
            if (finalTask) runtime.setVariable(processId, "leaveOutcome", "APPROVED");
            tasks.complete(taskId);
        }
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public void withdraw(StaffApplicationType type, long id, long actorId, String actorName) {
        var row = applications.lock(id, type.businessType);
        if (row == null) throw new BusinessException(ErrorCode.NOT_FOUND);
        if (row.applicantId() != actorId) throw forbidden();
        if (row.processInstanceId() == null || runtime.createProcessInstanceQuery().processInstanceId(row.processInstanceId()).count() == 0)
            throw new BusinessException(ErrorCode.APPLICATION_STATE_CHANGED);
        applications.event(id, actorId, actorName, "WITHDRAW", null, null, null);
        runtime.setVariable(row.processInstanceId(), "leaveOutcome", "WITHDRAWN");
        runtime.deleteProcessInstance(row.processInstanceId(), "WITHDRAWN");
    }

    private BusinessException alreadyHandled(StaffApplicationType type, String taskId, String actorNo) {
        return applications.historicalAssignment(taskId, actorNo, type.businessType) > 0
                ? new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED) : forbidden();
    }
    private BusinessException forbidden() { return new BusinessException(ErrorCode.FORBIDDEN); }
}
