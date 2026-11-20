package com.yuma.oa.modules.leave.infrastructure;

import com.yuma.oa.common.api.PageResult;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

@org.springframework.stereotype.Repository
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class LeaveQueryRepository {
    private final JdbcTemplate jdbc;
    private static final String FROM = " FROM oa_leave_application a JOIN org_employee e ON e.id=a.applicant_id JOIN org_department d ON d.id=e.department_id JOIN ACT_HI_PROCINST h ON h.PROC_INST_ID_=a.process_instance_id LEFT JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id LEFT JOIN ACT_HI_VARINST v ON v.PROC_INST_ID_=a.process_instance_id AND v.NAME_='leaveOutcome' ";
    public record CurrentNode(String nodeKey, String nodeName, String assigneeName) {}
    public record Summary(String applicationId, String businessType, String leaveType, String applicantId,
                          String applicantName, String departmentName, String startTime, String endTime,
                          long durationHours, String reason, String status, String submittedAt,
                          CurrentNode currentNode, List<String> allowedActions, String taskId, String taskCreatedAt) {}

    /** 按分页条件查询当前员工的申请。 */
    public PageResult<Summary> mine(long employeeId, long page, int size) {
        return query(" WHERE a.applicant_id=? AND (t.ID_ IS NOT NULL OR v.TEXT_ IN ('APPROVED','REJECTED','WITHDRAWN')) ", employeeId, page, size, false);
    }

    /** 查询当前员工有权办理的待办任务。 */
    public PageResult<Summary> todo(String employeeNo, long page, int size) {
        return query(" WHERE t.ASSIGNEE_=? ", employeeNo, page, size, true);
    }

    /** 按主键读取申请及其当前审批状态。 */
    public Summary byId(long id) {
        var rows = query(" WHERE a.id=? AND (t.ID_ IS NOT NULL OR v.TEXT_ IN ('APPROVED','REJECTED','WITHDRAWN')) ", id, 1, 1, false).records();
        return rows.isEmpty() ? null : rows.getFirst();
    }

    /** 查询符合范围条件的条数和当前页记录，并组装业务投影。 */
    private PageResult<Summary> query(String where, Object identity, long page, int size, boolean todo) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        long total = java.util.Objects.requireNonNull(jdbc.queryForObject("SELECT COUNT(*)" + FROM + where, Long.class, identity));
        String select = "SELECT a.id,a.leave_type,e.id,e.name,d.name,a.start_at,a.end_at,a.reason,a.created_at,t.ID_,t.TASK_DEF_KEY_,t.NAME_,t.CREATE_TIME_,t.ASSIGNEE_,v.TEXT_";
        var rows = jdbc.query(select + FROM + where + " ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?", (rs, n) -> {
            var start = rs.getObject(6, java.time.LocalDateTime.class);
            var end = rs.getObject(7, java.time.LocalDateTime.class);
            String assignee = rs.getString(14);
            String name = assignee == null ? null : jdbc.query("SELECT name FROM org_employee WHERE employee_no=?", x -> x.next() ? x.getString(1) : null, assignee);
            return new Summary(Long.toString(rs.getLong(1)), "leave", rs.getString(2), Long.toString(rs.getLong(3)),
                    rs.getString(4), rs.getString(5), start.atOffset(ZoneOffset.ofHours(8)).toString(),
                    end.atOffset(ZoneOffset.ofHours(8)).toString(), Duration.between(start,end).toHours(), rs.getString(8),
                    rs.getString(10) == null ? rs.getString(15) : "PENDING", formatLocal(rs.getObject(9, java.time.LocalDateTime.class)), rs.getString(10) == null ? null : new CurrentNode(rs.getString(11),rs.getString(12),name),
                    List.of(), todo ? rs.getString(10) : null, todo ? format(rs.getTimestamp(13)) : null);
        }, identity, size, (page - 1) * size);
        return new PageResult<>(page,size,total,rows);
    }

    /** 以北京时间偏移输出时间戳。 */
    private String format(Timestamp value) { return value.toInstant().atOffset(ZoneOffset.ofHours(8)).toString(); }
    /** 为数据库本地时间附加北京时间偏移。 */
    private String formatLocal(java.time.LocalDateTime value) { return value.atOffset(ZoneOffset.ofHours(8)).toString(); }
}
