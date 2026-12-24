package com.yuma.oa.modules.travel.infrastructure;

import com.yuma.oa.common.api.PageResult;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class BusinessTripQueryRepository {
    private final com.yuma.oa.modules.approval.application.ApprovalOperations operations;
    private final BusinessTripQueryMapper queries;
    public record Node(String nodeKey, String nodeName, String assigneeName) {}
    public record Summary(String applicationId, String businessType, String tripType, String applicantId,
            String applicantName, String departmentName, String departureCity, String destinationCity,
            String startTime, String endTime, long durationHours, String purpose, String status,
            String submittedAt, Node currentNode, String taskId) {}
    public record Event(String action,String actorName,String nodeName,String occurredAt,String comment,
            String targetEmployeeId,String targetEmployeeName,String taskKind) {
        public Event(String action,String actorName,String nodeName,String occurredAt,String comment) {
            this(action,actorName,nodeName,occurredAt,comment,null,null,null);
        }
        public Event(com.yuma.oa.modules.approval.application.ApprovalOperations.Event e) {
            this(e.action(),e.actorName(),e.nodeName(),e.occurredAt(),e.comment(),e.targetEmployeeId(),e.targetEmployeeName(),e.taskKind());
        }
    }
    public record Detail(Summary application, java.math.BigDecimal estimatedAmount, String remark,
            List<Event> history, String currentTaskId, List<String> allowedActions) {}
    public record Done(Summary application, String taskId, String action, String handledAt, String comment) {}

    /** 按分页条件查询当前员工的申请。 */
    public PageResult<Summary> mine(long employeeId, long page, int size) {
        return query(employeeId, null, null, page, size);
    }
    /** 查询当前员工有权办理的待办任务。 */
    public PageResult<Summary> todo(String employeeNo, long page, int size) {
        return query(null, employeeNo, null, page, size);
    }
    /** 按办理时间查询当前员工的已办记录。 */
    public PageResult<Done> done(long actorId, long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var handledPage = operations.done(com.yuma.oa.modules.approval.application.ApprovalBusiness.TRIP,actorId,page,size);
        long total = handledPage.total();
        var events = handledPage.records();
        var records = new java.util.ArrayList<Done>();
        for (var event : events) {
            var summaries = query(null, null, event.applicationId(), 1, 1).records();
            if (summaries.isEmpty()) throw new IllegalStateException("Missing process state for handled trip");
            records.add(new Done(summaries.getFirst(),event.taskId(),event.action(),formatLocal(event.occurredAt()),event.comment()));
        }
        return new PageResult<>(page,size,total,records);
    }
    /** 按当前员工的权限和参与关系读取单据详情。 */
    public Detail detail(long id, long actorId, String actorNo, boolean admin, boolean canDecide, boolean canWithdraw) {
        var applicationOwner = queries.owner(id);
        if (applicationOwner == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var tasks = queries.tasks(id);
        boolean owner = applicationOwner.applicantId() == actorId;
        boolean assigned = !tasks.isEmpty() && actorNo.equals(tasks.getFirst().assignee());
        long handled = operations.participated(com.yuma.oa.modules.approval.application.ApprovalBusiness.TRIP,id,actorId) ? 1 : 0;
        if (!owner && !assigned && !admin && handled == 0) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var rows = query(null, null, id, 1, 1).records();
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var events = new java.util.ArrayList<Event>();
        var submission = queries.submission(id);
        if (submission != null) events.add(new Event("SUBMIT", submission.name(), null, formatLocal(submission.occurredAt()), null));
        events.addAll(operations.events(com.yuma.oa.modules.approval.application.ApprovalBusiness.TRIP,id).stream().map(Event::new).toList());
        var allowed = new java.util.ArrayList<String>();
        if (assigned) allowed.addAll(operations.allowed(com.yuma.oa.modules.approval.application.ApprovalBusiness.TRIP,tasks.getFirst().taskId(),actorId));
        if (owner && canWithdraw && !tasks.isEmpty()) allowed.add("WITHDRAW");
        return new Detail(rows.getFirst(),applicationOwner.amount(),applicationOwner.remark(),List.copyOf(events),assigned ? tasks.getFirst().taskId() : null,List.copyOf(allowed));
    }
    /** 查询符合范围条件的条数和当前页记录，并组装业务投影。 */
    private PageResult<Summary> query(Long employeeId, String employeeNo, Long applicationId, long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        long total = queries.count(employeeId, employeeNo, applicationId);
        var offset = ZoneOffset.ofHours(8);
        boolean todo = employeeNo != null;
        var records = queries.find(employeeId, employeeNo, applicationId, size, (page - 1) * size).stream().map(row -> {
            String taskId = row.taskId();
            return new Summary(Long.toString(row.id()), "business-trip", row.kind(), Long.toString(row.applicantId()),
                    row.applicantName(), row.departmentName(), row.departureCity(), row.destinationCity(),
                    row.startAt().atOffset(offset).toString(), row.endAt().atOffset(offset).toString(),
                    Duration.between(row.startAt(), row.endAt()).toHours(), row.purpose(),
                    taskId == null ? row.outcome() : "PENDING", row.submittedAt().atOffset(offset).toString(),
                    taskId == null ? null : new Node(row.nodeKey(), row.nodeName(), row.assigneeName()),
                    todo ? taskId : null);
        }).toList();
        return new PageResult<>(page, size, total, records);
    }

    /** 以北京时间偏移输出数据库记录的事件时间。 */
    private String formatLocal(LocalDateTime time) {
        return time.atOffset(ZoneOffset.ofHours(8)).toString();
    }
}
