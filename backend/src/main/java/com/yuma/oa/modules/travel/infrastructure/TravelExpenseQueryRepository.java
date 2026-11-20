package com.yuma.oa.modules.travel.infrastructure;

import com.yuma.oa.common.api.PageResult;
import java.time.Duration;
import java.time.ZoneOffset;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

/**
 * 差旅报销的列表与详情查询。审批状态以 Flowable 为准：有活跃任务即 PENDING，流程结束后取历史变量 leaveOutcome。
 * 只有已提交（有流程实例）的报销单会出现在我的申请、待办、已办中。
 */
@Repository
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseQueryRepository {
    private final JdbcTemplate jdbc;
    public record Node(String nodeKey, String nodeName, String assigneeName) {}
    public record Summary(String applicationId, String businessType, String expenseType, String applicantId,
            String applicantName, String departmentName, String startTime, String endTime, long durationHours,
            String purpose, String status, String submittedAt, Node currentNode, String taskId) {}
    public record Event(String action, String actorName, String nodeName, String occurredAt, String comment) {}
    public record Detail(Summary application, java.math.BigDecimal requestedAmount, List<Event> history,
            String currentTaskId, List<String> allowedActions) {}
    public record Done(Summary application, String taskId, String action, String handledAt, String comment) {}
    private static final String FROM = " FROM oa_travel_expense_draft a JOIN org_employee e ON e.id=a.applicant_id JOIN org_department d ON d.id=e.department_id JOIN ACT_HI_PROCINST h ON h.PROC_INST_ID_=a.process_instance_id LEFT JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id LEFT JOIN ACT_HI_VARINST v ON v.PROC_INST_ID_=a.process_instance_id AND v.NAME_='leaveOutcome' LEFT JOIN org_employee assignee ON assignee.employee_no=t.ASSIGNEE_ ";

    /** 按分页条件查询当前员工的申请。 */
    public PageResult<Summary> mine(long employeeId, long page, int size) {
        return query(" WHERE a.applicant_id=? AND (t.ID_ IS NOT NULL OR v.TEXT_ IN ('APPROVED','REJECTED','WITHDRAWN')) ", employeeId, page, size, false);
    }
    /** 查询当前员工有权办理的待办任务。 */
    public PageResult<Summary> todo(String employeeNo, long page, int size) {
        return query(" WHERE t.ASSIGNEE_=? ", employeeNo, page, size, true);
    }
    /** 按办理时间查询当前员工的已办记录。 */
    public PageResult<Done> done(long actorId, long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        long total = java.util.Objects.requireNonNull(jdbc.queryForObject("SELECT COUNT(*) FROM oa_travel_expense_event WHERE actor_id=? AND action IN ('APPROVE','REJECT')",Long.class,actorId));
        var events = jdbc.query("SELECT application_id,task_id,action,occurred_at,comment_text FROM oa_travel_expense_event WHERE actor_id=? AND action IN ('APPROVE','REJECT') ORDER BY occurred_at DESC,id DESC LIMIT ? OFFSET ?",
                (rs,n) -> new Object[]{rs.getLong(1),rs.getString(2),rs.getString(3),rs.getObject(4,java.time.LocalDateTime.class),rs.getString(5)},actorId,size,(page-1)*size);
        var records = new java.util.ArrayList<Done>();
        for (var event : events) {
            var summaries = query(" WHERE a.id=? AND (t.ID_ IS NOT NULL OR v.TEXT_ IN ('APPROVED','REJECTED','WITHDRAWN')) ",event[0],1,1,false).records();
            if (summaries.isEmpty()) throw new IllegalStateException("Missing process state for handled expense");
            records.add(new Done(summaries.getFirst(),(String)event[1],(String)event[2],((java.time.LocalDateTime)event[3]).atOffset(ZoneOffset.ofHours(8)).toString(),(String)event[4]));
        }
        return new PageResult<>(page,size,total,records);
    }
    /** 按当前员工的权限和参与关系读取单据详情。 */
    public Detail detail(long id, long actorId, String actorNo, boolean admin, boolean canDecide, boolean canWithdraw) {
        var owners = jdbc.query("SELECT applicant_id,requested_amount FROM oa_travel_expense_draft WHERE id=?",
                (rs,n) -> new Object[]{rs.getLong(1),rs.getBigDecimal(2)}, id);
        if (owners.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var task = jdbc.query("SELECT t.ID_,t.ASSIGNEE_ FROM oa_travel_expense_draft a JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id WHERE a.id=?",
                (rs,n) -> new String[]{rs.getString(1),rs.getString(2)},id);
        boolean owner = (long) owners.getFirst()[0] == actorId;
        boolean assigned = !task.isEmpty() && actorNo.equals(task.getFirst()[1]);
        Long handled = jdbc.queryForObject("SELECT COUNT(*) FROM oa_travel_expense_event WHERE application_id=? AND actor_id=? AND action IN ('APPROVE','REJECT')",Long.class,id,actorId);
        if (!owner && !assigned && !admin && (handled == null || handled == 0)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var rows = query(" WHERE a.id=? AND (t.ID_ IS NOT NULL OR v.TEXT_ IN ('APPROVED','REJECTED','WITHDRAWN')) ",id,1,1,false).records();
        if (rows.isEmpty()) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        var events = new java.util.ArrayList<Event>();
        // 提交动作没有事件行，详情里按草稿的提交时间合成一条 SUBMIT，历史从提交开始
        jdbc.query("SELECT e.name,a.submitted_at FROM oa_travel_expense_draft a JOIN org_employee e ON e.id=a.applicant_id WHERE a.id=?",rs -> {
            if (rs.next()) events.add(new Event("SUBMIT",rs.getString(1),null,rs.getObject(2,java.time.LocalDateTime.class).atOffset(ZoneOffset.ofHours(8)).toString(),null));
            return null;
        },id);
        events.addAll(jdbc.query("SELECT action,actor_name,node_name,occurred_at,comment_text FROM oa_travel_expense_event WHERE application_id=? ORDER BY occurred_at,id",
                (rs,n) -> new Event(rs.getString(1),rs.getString(2),rs.getString(3),rs.getObject(4,java.time.LocalDateTime.class).atOffset(ZoneOffset.ofHours(8)).toString(),rs.getString(5)),id));
        var allowed = new java.util.ArrayList<String>();
        if (assigned && canDecide) { allowed.add("APPROVE"); allowed.add("REJECT"); }
        if (owner && canWithdraw && !task.isEmpty()) allowed.add("WITHDRAW");
        return new Detail(rows.getFirst(),(java.math.BigDecimal) owners.getFirst()[1],List.copyOf(events),assigned ? task.getFirst()[0] : null,List.copyOf(allowed));
    }
    /** 查询符合范围条件的条数和当前页记录，并组装业务投影。 */
    private PageResult<Summary> query(String where, Object identity, long page, int size, boolean todo) {
        if (page < 1 || size < 1 || size > 100 || page > Long.MAX_VALUE / size) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        long total = java.util.Objects.requireNonNull(jdbc.queryForObject("SELECT COUNT(*)" + FROM + where, Long.class, identity));
        String select = "SELECT a.id,a.business_type,e.id,e.name,d.name,a.start_at,a.end_at,a.purpose,a.submitted_at,t.ID_,t.TASK_DEF_KEY_,t.NAME_,assignee.name,v.TEXT_";
        var records = jdbc.query(select + FROM + where + " ORDER BY a.submitted_at DESC,a.id DESC LIMIT ? OFFSET ?", (rs,n) -> {
            var start = rs.getObject(6,java.time.LocalDateTime.class);
            var end = rs.getObject(7,java.time.LocalDateTime.class);
            var submitted = rs.getObject(9,java.time.LocalDateTime.class);
            String taskId = rs.getString(10);
            return new Summary(Long.toString(rs.getLong(1)),"travel-expense",rs.getString(2),Long.toString(rs.getLong(3)),
                    rs.getString(4),rs.getString(5),start.atOffset(ZoneOffset.ofHours(8)).toString(),
                    end.atOffset(ZoneOffset.ofHours(8)).toString(),Duration.between(start,end).toHours(),rs.getString(8),
                    taskId == null ? rs.getString(14) : "PENDING",submitted.atOffset(ZoneOffset.ofHours(8)).toString(),
                    taskId == null ? null : new Node(rs.getString(11),rs.getString(12),rs.getString(13)),todo ? taskId : null);
        },identity,size,(page-1)*size);
        return new PageResult<>(page,size,total,records);
    }
}
