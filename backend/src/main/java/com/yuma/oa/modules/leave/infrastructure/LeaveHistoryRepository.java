package com.yuma.oa.modules.leave.infrastructure;

import com.yuma.oa.common.api.PageResult;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class LeaveHistoryRepository {
    private final JdbcTemplate jdbc;
    private final LeaveQueryRepository summaries;
    public record Event(String action, String actorName, String nodeName, String occurredAt, String comment) {}
    public record TaskRef(String taskId, String nodeKey, String nodeName) {}
    public record Detail(LeaveQueryRepository.Summary application, LeaveQueryRepository.CurrentNode currentNode,
                         List<Event> history, TaskRef currentTask, List<String> allowedActions) {}
    public record Done(String applicationId, String businessType, String leaveType, String applicantId, String applicantName,
                       String departmentName, String startTime, String endTime, long durationHours, String reason,
                       String status, String submittedAt, LeaveQueryRepository.CurrentNode currentNode,
                       List<String> allowedActions, String taskId, String taskCreatedAt, String action, String handledAt, String comment) {}

    /** 按当前员工的权限和参与关系读取单据详情。 */
    public Detail detail(long id, long actorId, String actorNo, boolean admin, boolean canDecide, boolean canWithdraw) {
        var owners = jdbc.query("SELECT applicant_id FROM oa_leave_application WHERE id=?", (rs,n) -> rs.getLong(1), id);
        if (owners.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var tasks = jdbc.query("SELECT t.ID_,t.TASK_DEF_KEY_,t.NAME_,t.ASSIGNEE_ FROM oa_leave_application a JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id WHERE a.id=?", (rs,n) -> new String[]{rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4)}, id);
        var isOwner = owners.getFirst() == actorId;
        var isAssignee = !tasks.isEmpty() && actorNo.equals(tasks.getFirst()[3]);
        var handled = jdbc.queryForObject("SELECT COUNT(*) FROM oa_leave_event WHERE application_id=? AND actor_id=? AND action IN ('APPROVE','REJECT')", Long.class, id, actorId);
        if (!isOwner && !isAssignee && !admin && (handled == null || handled == 0)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var summary = summaries.byId(id);
        if (summary == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var history = new ArrayList<Event>();
        jdbc.query("SELECT e.name,a.created_at FROM oa_leave_application a JOIN org_employee e ON e.id=a.applicant_id WHERE a.id=?", rs -> {
            if (rs.next()) history.add(new Event("SUBMIT",rs.getString(1),null,rs.getObject(2,java.time.LocalDateTime.class).atOffset(ZoneOffset.ofHours(8)).toString(),null));
            return null;
        }, id);
        history.addAll(jdbc.query("SELECT action,actor_name,node_name,occurred_at,comment_text FROM oa_leave_event WHERE application_id=? ORDER BY occurred_at,id", (rs,n) ->
                new Event(rs.getString(1),rs.getString(2),rs.getString(3),rs.getObject(4,java.time.LocalDateTime.class).atOffset(ZoneOffset.ofHours(8)).toString(),rs.getString(5)), id));
        var actions = new ArrayList<String>();
        if (isAssignee && canDecide) { actions.add("APPROVE"); actions.add("REJECT"); }
        if (isOwner && canWithdraw && !tasks.isEmpty()) actions.add("WITHDRAW");
        TaskRef current = isAssignee ? new TaskRef(tasks.getFirst()[0],tasks.getFirst()[1],tasks.getFirst()[2]) : null;
        return new Detail(summary, summary.currentNode(), List.copyOf(history), current, List.copyOf(actions));
    }

    /** 按办理时间查询当前员工的已办记录。 */
    public PageResult<Done> done(long actorId, long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        Long total = jdbc.queryForObject("SELECT COUNT(*) FROM oa_leave_event WHERE actor_id=? AND action IN ('APPROVE','REJECT')", Long.class, actorId);
        var events = jdbc.query("SELECT application_id,task_id,action,occurred_at,comment_text FROM oa_leave_event WHERE actor_id=? AND action IN ('APPROVE','REJECT') ORDER BY occurred_at DESC,id DESC LIMIT ? OFFSET ?", (rs,n) -> new Object[]{rs.getLong(1),rs.getString(2),rs.getString(3),rs.getObject(4,java.time.LocalDateTime.class),rs.getString(5)}, actorId,size,(page-1)*size);
        var records = new ArrayList<Done>();
        for (var event : events) {
            var s = summaries.byId((long)event[0]);
            if (s == null) throw new IllegalStateException("Missing process state for handled task");
            records.add(new Done(s.applicationId(),s.businessType(),s.leaveType(),s.applicantId(),s.applicantName(),s.departmentName(),s.startTime(),s.endTime(),s.durationHours(),s.reason(),s.status(),s.submittedAt(),s.currentNode(),List.of(),(String)event[1],null,(String)event[2],((java.time.LocalDateTime)event[3]).atOffset(ZoneOffset.ofHours(8)).toString(),(String)event[4]));
        }
        return new PageResult<>(page,size,total == null ? 0 : total,records);
    }
}
