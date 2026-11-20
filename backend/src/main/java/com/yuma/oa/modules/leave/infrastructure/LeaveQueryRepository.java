package com.yuma.oa.modules.leave.infrastructure;

import com.yuma.oa.common.api.PageResult;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

@org.springframework.stereotype.Repository
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class LeaveQueryRepository {
    private final LeaveQueryMapper queries;
    public record CurrentNode(String nodeKey, String nodeName, String assigneeName) {}
    public record Summary(String applicationId, String businessType, String leaveType, String applicantId,
                          String applicantName, String departmentName, String startTime, String endTime,
                          long durationHours, String reason, String status, String submittedAt,
                          CurrentNode currentNode, List<String> allowedActions, String taskId, String taskCreatedAt) {}

    /** 按分页条件查询当前员工的申请。 */
    public PageResult<Summary> mine(long employeeId, long page, int size) {
        return query(employeeId, null, null, page, size);
    }

    /** 查询当前员工有权办理的待办任务。 */
    public PageResult<Summary> todo(String employeeNo, long page, int size) {
        return query(null, employeeNo, null, page, size);
    }

    /** 按主键读取申请及其当前审批状态。 */
    public Summary byId(long id) {
        var rows = query(null, null, id, 1, 1).records();
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 查询符合范围条件的条数和当前页记录，并组装业务投影。 */
    private PageResult<Summary> query(Long employeeId, String employeeNo, Long applicationId, long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        long total = queries.count(employeeId, employeeNo, applicationId);
        var offset = ZoneOffset.ofHours(8);
        boolean todo = employeeNo != null;
        var records = queries.find(employeeId, employeeNo, applicationId, size, (page - 1) * size).stream().map(row -> {
            String taskId = row.taskId();
            return new Summary(Long.toString(row.id()), "leave", row.kind(), Long.toString(row.applicantId()),
                    row.applicantName(), row.departmentName(), row.startAt().atOffset(offset).toString(), row.endAt().atOffset(offset).toString(),
                    Duration.between(row.startAt(), row.endAt()).toHours(), row.purpose(),
                    taskId == null ? row.outcome() : "PENDING", row.submittedAt().atOffset(offset).toString(),
                    taskId == null ? null : new CurrentNode(row.nodeKey(), row.nodeName(), row.assigneeName()),
                    List.of(), todo ? taskId : null, todo ? format(row.taskCreatedAt()) : null);
        }).toList();
        return new PageResult<>(page, size, total, records);
    }

    /** 以北京时间偏移输出时间戳。 */
    private String format(Timestamp value) { return value.toInstant().atOffset(ZoneOffset.ofHours(8)).toString(); }
}
