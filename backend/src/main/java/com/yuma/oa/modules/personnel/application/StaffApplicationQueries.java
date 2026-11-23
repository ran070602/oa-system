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
    private final StaffApplicationMapper applications;
    public record Node(String nodeKey, String nodeName, String assigneeName) {}
    public record Summary(String applicationId, String businessType, String applicantId, String applicantName,
            String departmentName, String overtimeType, String startTime, String endTime, Long durationHours,
            LocalDate effectiveDate, String reason, String status, String submittedAt, Node currentNode, String taskId) {}
    public record Event(String action, String actorName, String nodeName, String occurredAt, String comment) {}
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
        if (!owner && !assigned && !admin && applications.handled(id, actorId) == 0) throw new BusinessException(ErrorCode.FORBIDDEN);
        var history = new ArrayList<Event>();
        history.add(new Event("SUBMIT", row.applicantName(), null, format(row.createdAt()), null));
        for (var event : applications.history(id)) history.add(new Event(event.action(), event.actorName(), event.nodeName(), format(event.occurredAt()), event.comment()));
        var allowed = new ArrayList<String>();
        if (assigned && canDecide) { allowed.add("APPROVE"); allowed.add("REJECT"); }
        if (owner && canWithdraw && row.taskId() != null) allowed.add("WITHDRAW");
        return new Detail(summary(row, assigned), row.workSummary(), row.handoverPlan(), List.copyOf(history),
                assigned ? row.taskId() : null, List.copyOf(allowed));
    }

    public PageResult<Done> done(StaffApplicationType type, long actorId, long page, int size) {
        page(page, size);
        var events = applications.done(type.businessType, actorId, size, (page - 1) * size);
        var records = events.stream().map(event -> new Done(summary(row(type, event.applicationId()), false), event.taskId(),
                event.action(), format(event.occurredAt()), event.comment())).toList();
        return new PageResult<>(page, size, applications.countDone(type.businessType, actorId), records);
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
