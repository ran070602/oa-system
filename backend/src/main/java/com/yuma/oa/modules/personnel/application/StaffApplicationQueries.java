package com.yuma.oa.modules.personnel.application;

import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.personnel.domain.StaffApplicationRequest;
import com.yuma.oa.modules.personnel.domain.StaffApplicationType;
import com.yuma.oa.modules.personnel.infrastructure.StaffApplicationMapper;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class StaffApplicationQueries {
    private final com.yuma.oa.modules.approval.application.ApprovalOperations operations;
    private final StaffApplicationMapper applications;
    public record Node(String nodeKey, String nodeName, String assigneeName) {}
    public record Summary(String applicationId, String businessType, String applicantId, String applicantName,
            String departmentName, String overtimeType, String startTime, String endTime, Long durationHours,
            LocalDate effectiveDate, String reason, String status, String submittedAt, Node currentNode, String taskId) {}
    public record Event(String action,String actorName,String nodeName,String occurredAt,String comment,
            String targetEmployeeId,String targetEmployeeName,String taskKind) {
        public Event(String action,String actorName,String nodeName,String occurredAt,String comment) {
            this(action,actorName,nodeName,occurredAt,comment,null,null,null);
        }
        public Event(com.yuma.oa.modules.approval.application.ApprovalOperations.Event e) {
            this(e.action(),e.actorName(),e.nodeName(),e.occurredAt(),e.comment(),e.targetEmployeeId(),e.targetEmployeeName(),e.taskKind());
        }
    }
    public record Detail(Summary application, String workSummary, String handoverPlan, List<Event> history,
            String currentTaskId, List<String> allowedActions) {}
    public record Done(Summary application, String taskId, String action, String handledAt, String comment) {}

    public PageResult<Summary> mine(StaffApplicationType type, long employeeId, long page, int size) {
        return list(type, employeeId, null, page, size);
    }
    public PageResult<Summary> todo(StaffApplicationType type, String employeeNo, long page, int size) {
        return list(type, null, employeeNo, page, size);
    }
    private PageResult<Summary> list(StaffApplicationType type, Long employeeId, String employeeNo, long page, int size) {
        page(page, size);
        var rows = applications.rows(type.businessType, employeeId, employeeNo, null, size, (page - 1) * size);
        return new PageResult<>(page, size, applications.count(type.businessType, employeeId, employeeNo, null),
                rows.stream().map(row -> summary(row, employeeNo != null)).toList());
    }

    public Detail detail(StaffApplicationType type, long id, long actorId, String actorNo,
            boolean admin, boolean canDecide, boolean canWithdraw) {
        var row = row(type, id);
        boolean owner = row.applicantId() == actorId;
        boolean assigned = row.taskId() != null && actorNo.equals(row.assignee());
        if (!owner && !assigned && !admin && !operations.participated(com.yuma.oa.modules.approval.application.ApprovalBusiness.from(type.businessType),id,actorId)) throw new BusinessException(ErrorCode.FORBIDDEN);
        var history = new ArrayList<Event>();
        history.add(new Event("SUBMIT", row.applicantName(), null, format(row.createdAt()), null));
        history.addAll(operations.events(com.yuma.oa.modules.approval.application.ApprovalBusiness.from(type.businessType),id).stream().map(Event::new).toList());
        var allowed = new ArrayList<String>();
        if (assigned) allowed.addAll(operations.allowed(com.yuma.oa.modules.approval.application.ApprovalBusiness.from(type.businessType),row.taskId(),actorId));
        if (owner && canWithdraw && row.taskId() != null) allowed.add("WITHDRAW");
        return new Detail(summary(row, assigned), row.workSummary(), row.handoverPlan(), List.copyOf(history),
                assigned ? row.taskId() : null, List.copyOf(allowed));
    }

    public PageResult<Done> done(StaffApplicationType type, long actorId, long page, int size) {
        page(page, size);
        var handledPage = operations.done(com.yuma.oa.modules.approval.application.ApprovalBusiness.from(type.businessType),actorId,page,size);
        var events = handledPage.records();
        var records = events.stream().map(event -> new Done(summary(row(type, event.applicationId()), false), event.taskId(),
                event.action(), format(event.occurredAt()), event.comment())).toList();
        return new PageResult<>(page, size, handledPage.total(), records);
    }

    private StaffApplicationMapper.Row row(StaffApplicationType type, long id) {
        var rows = applications.rows(type.businessType, null, null, id, 1, 0);
        if (rows.isEmpty()) throw new BusinessException(ErrorCode.NOT_FOUND);
        return rows.getFirst();
    }
    private Summary summary(StaffApplicationMapper.Row row, boolean includeTask) {
        String status = row.taskId() != null ? "PENDING" : row.outcome();
        if (!List.of("PENDING", "APPROVED", "REJECTED", "WITHDRAWN").contains(status == null ? "" : status))
            throw new IllegalStateException("Missing staff application engine state");
        return new Summary(Long.toString(row.id()), row.businessType(), Long.toString(row.applicantId()), row.applicantName(), row.departmentName(),
                row.overtimeType(), format(row.startAt()), format(row.endAt()), row.startAt() == null ? null : Duration.between(row.startAt(), row.endAt()).toHours(),
                row.effectiveDate(), row.reason(), status, format(row.createdAt()), row.taskId() == null ? null : new Node(row.nodeKey(), row.nodeName(), row.assigneeName()),
                includeTask ? row.taskId() : null);
    }
    private String format(LocalDateTime value) { return value == null ? null : value.atOffset(StaffApplicationRequest.BUSINESS_OFFSET).toString(); }
    private void page(long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size)
            throw new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of("page", "页码从 1 开始，size 为 1～100"));
    }
}
