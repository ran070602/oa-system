package com.yuma.oa.modules.leave.infrastructure;

import com.yuma.oa.common.api.PageResult;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class LeaveHistoryRepository {
    private final com.yuma.oa.modules.approval.application.ApprovalOperations operations;
    private final LeaveHistoryMapper historyQueries;
    private final LeaveQueryRepository summaries;
    public record Event(String action,String actorName,String nodeName,String occurredAt,String comment,
            String targetEmployeeId,String targetEmployeeName,String taskKind) {
        public Event(String action,String actorName,String nodeName,String occurredAt,String comment) {
            this(action,actorName,nodeName,occurredAt,comment,null,null,null);
        }
        public Event(com.yuma.oa.modules.approval.application.ApprovalOperations.Event e) {
            this(e.action(),e.actorName(),e.nodeName(),e.occurredAt(),e.comment(),e.targetEmployeeId(),e.targetEmployeeName(),e.taskKind());
        }
    }
    public record TaskRef(String taskId, String nodeKey, String nodeName) {}
    public record Detail(LeaveQueryRepository.Summary application, LeaveQueryRepository.CurrentNode currentNode,
                         List<Event> history, TaskRef currentTask, List<String> allowedActions) {}
    public record Done(String applicationId, String businessType, String leaveType, String applicantId, String applicantName,
                       String departmentName, String startTime, String endTime, long durationHours, String reason,
                       String status, String submittedAt, LeaveQueryRepository.CurrentNode currentNode,
                       List<String> allowedActions, String taskId, String taskCreatedAt, String action, String handledAt, String comment) {}

    /** 按当前员工的权限和参与关系读取单据详情。 */
    public Detail detail(long id, long actorId, String actorNo, boolean admin, boolean canDecide, boolean canWithdraw) {
        var applicationOwner = historyQueries.owner(id);
        if (applicationOwner == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var tasks = historyQueries.tasks(id);
        var isOwner = applicationOwner == actorId;
        var isAssignee = !tasks.isEmpty() && actorNo.equals(tasks.getFirst().assignee());
        long handled = operations.participated(com.yuma.oa.modules.approval.application.ApprovalBusiness.LEAVE,id,actorId) ? 1 : 0;
        if (!isOwner && !isAssignee && !admin && handled == 0) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var summary = summaries.byId(id);
        if (summary == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var history = new ArrayList<Event>();
        var submission = historyQueries.submission(id);
        if (submission != null) history.add(new Event("SUBMIT", submission.name(), null, formatLocal(submission.occurredAt()), null));
        history.addAll(operations.events(com.yuma.oa.modules.approval.application.ApprovalBusiness.LEAVE,id).stream().map(Event::new).toList());
        var actions = new ArrayList<String>();
        if (isAssignee) actions.addAll(operations.allowed(com.yuma.oa.modules.approval.application.ApprovalBusiness.LEAVE,tasks.getFirst().taskId(),actorId));
        if (isOwner && canWithdraw && !tasks.isEmpty()) actions.add("WITHDRAW");
        TaskRef current = isAssignee ? new TaskRef(tasks.getFirst().taskId(),tasks.getFirst().nodeKey(),tasks.getFirst().nodeName()) : null;
        return new Detail(summary, summary.currentNode(), List.copyOf(history), current, List.copyOf(actions));
    }

    /** 按办理时间查询当前员工的已办记录。 */
    public PageResult<Done> done(long actorId, long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var handledPage = operations.done(com.yuma.oa.modules.approval.application.ApprovalBusiness.LEAVE,actorId,page,size);
        long total = handledPage.total();
        var events = handledPage.records();
        var records = new ArrayList<Done>();
        for (var event : events) {
            var s = summaries.byId(event.applicationId());
            if (s == null) throw new IllegalStateException("Missing process state for handled task");
            records.add(new Done(s.applicationId(),s.businessType(),s.leaveType(),s.applicantId(),s.applicantName(),s.departmentName(),s.startTime(),s.endTime(),s.durationHours(),s.reason(),s.status(),s.submittedAt(),s.currentNode(),List.of(),event.taskId(),null,event.action(),formatLocal(event.occurredAt()),event.comment()));
        }
        return new PageResult<>(page,size,total,records);
    }

    /** 以北京时间偏移输出数据库记录的事件时间。 */
    private String formatLocal(LocalDateTime time) {
        return time.atOffset(ZoneOffset.ofHours(8)).toString();
    }
}
