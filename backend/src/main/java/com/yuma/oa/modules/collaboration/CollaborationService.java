package com.yuma.oa.modules.collaboration;

import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.modules.notification.NotificationService;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!test & !flowable-test")
@RequiredArgsConstructor
public class CollaborationService {
    public enum ReportScope { MINE, TEAM }
    public enum TaskScope { ASSIGNED, CREATED }
    public enum TaskStatus { OPEN, IN_PROGRESS, COMPLETED, CANCELLED }

    private static final ZoneId BEIJING = ZoneId.of("Asia/Shanghai");
    private final CollaborationMapper mapper;
    private final NotificationService notifications;

    @Transactional(readOnly = true)
    public PageResult<CollaborationMapper.Report> reports(long employee, ReportScope scope, long page, int size) {
        long offset = offset(page, size);
        boolean team = scope == ReportScope.TEAM;
        return new PageResult<>(page, size, mapper.countReports(employee, team), mapper.reports(employee, team, size, offset));
    }

    public CollaborationMapper.Report report(long employee, long id) {
        var report = mapper.report(id, employee);
        if (report == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return report;
    }

    @Transactional
    public CollaborationMapper.Report createReport(long employee, LocalDate date, String completed, String nextPlan, String blockers) {
        if (date == null || date.getYear() < 1000 || date.isAfter(LocalDate.now(BEIJING))) throw invalid();
        try {
            mapper.insertReport(employee, date, clean(completed), clean(nextPlan), clean(blockers));
        } catch (DuplicateKeyException failure) {
            throw conflict();
        }
        return mapper.ownReport(employee, date);
    }

    @Transactional
    public CollaborationMapper.Report editReport(long employee, long id, int revision, String completed, String nextPlan, String blockers) {
        if (mapper.updateReport(id, employee, revision, clean(completed), clean(nextPlan), clean(blockers)) != 1) {
            checkOwnReport(employee, id);
            throw conflict();
        }
        return report(employee, id);
    }

    @Transactional
    public CollaborationMapper.Report submitReport(long employee, long id, int revision) {
        var draft = checkOwnReport(employee, id);
        if (draft.submittedAt() != null || draft.revision() != revision) throw conflict();
        if (draft.completed().isBlank()) throw invalid();
        if (mapper.submitReport(id, employee, revision, LocalDateTime.now(BEIJING)) != 1) throw conflict();
        return report(employee, id);
    }

    private CollaborationMapper.Report checkOwnReport(long employee, long id) {
        var report = report(employee, id);
        if (!report.authorId().equals(Long.toString(employee))) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return report;
    }

    @Transactional(readOnly = true)
    public PageResult<CollaborationMapper.Task> tasks(long employee, TaskScope scope, long page, int size) {
        long offset = offset(page, size);
        boolean created = scope == TaskScope.CREATED;
        return new PageResult<>(page, size, mapper.countTasks(employee, created), mapper.tasks(employee, created, size, offset));
    }

    public CollaborationMapper.Task task(long employee, long id) {
        var task = mapper.task(id, employee);
        if (task == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return task;
    }

    @Transactional
    public CollaborationMapper.Task createTask(long employee, long assignee, String title, String description, LocalDate dueDate) {
        if (title == null || title.isBlank() || (dueDate != null && (dueDate.getYear() < 1000 || dueDate.getYear() > 9999))) {
            throw invalid();
        }
        var now = LocalDateTime.now(BEIJING);
        if (mapper.insertTask(employee, assignee, title.strip(), clean(description), dueDate, now) != 1) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        long id = mapper.lastInsertedId();
        mapper.recordTask(id, employee, TaskStatus.OPEN.name(), now);
        if (employee != assignee) notifications.taskAssigned(assignee, title.strip());
        return task(employee, id);
    }

    @Transactional
    public CollaborationMapper.Task changeTask(long employee, long id, TaskStatus next) {
        var task = task(employee, id);
        String actor = Long.toString(employee);
        boolean cancel = next == TaskStatus.CANCELLED;
        if (!(cancel ? task.creatorId() : task.assigneeId()).equals(actor)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        var previous = TaskStatus.valueOf(task.status());
        boolean allowed = switch (previous) {
            case OPEN -> next == TaskStatus.IN_PROGRESS || next == TaskStatus.COMPLETED || cancel;
            case IN_PROGRESS -> next == TaskStatus.COMPLETED || cancel;
            default -> false;
        };
        if (!allowed || mapper.changeTask(id, employee, previous.name(), next.name()) != 1) throw conflict();
        mapper.recordTask(id, employee, next.name(), LocalDateTime.now(BEIJING));
        if (next == TaskStatus.COMPLETED && !task.creatorId().equals(actor)) {
            notifications.taskCompleted(Long.parseLong(task.creatorId()), task.title());
        }
        return task(employee, id);
    }

    static long offset(long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page - 1 > Long.MAX_VALUE / size) throw invalid();
        return (page - 1) * size;
    }

    private static String clean(String value) { return value == null ? "" : value.strip(); }

    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST); }
    private static ResponseStatusException conflict() { return new ResponseStatusException(HttpStatus.CONFLICT); }
}
