package com.oa.modules.leave.application;

import com.oa.modules.leave.domain.LeaveRules;
import com.oa.modules.organization.application.ApproverDirectory;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.HistoryService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("leave & !flowable-test")
@RequiredArgsConstructor
public class LeaveSubmissionService {
    private final JdbcTemplate jdbc;
    private final RuntimeService runtime;
    private final HistoryService history;
    private final ApproverDirectory approvers;

    public record Request(String leaveType, @com.fasterxml.jackson.annotation.JsonFormat(shape = com.fasterxml.jackson.annotation.JsonFormat.Shape.STRING) OffsetDateTime startTime,
                          @com.fasterxml.jackson.annotation.JsonFormat(shape = com.fasterxml.jackson.annotation.JsonFormat.Shape.STRING) OffsetDateTime endTime,
                          String reason, String requestId) {}
    public record Receipt(String applicationId, String submittedAt) {}

    @Transactional
    public Receipt submit(long employeeId, Request request) {
        try { if (!UUID.fromString(request.requestId()).toString().equals(request.requestId())) throw new IllegalArgumentException(); }
        catch (RuntimeException e) { throw invalid("requestId"); }
        if (request.leaveType() == null) throw invalid("leaveType");
        if (request.startTime() == null) throw invalid("startTime");
        if (request.endTime() == null) throw invalid("endTime");
        if (request.reason() == null) throw invalid("reason");
        byte[] fingerprint;
        try {
            var digest = MessageDigest.getInstance("SHA-256");
            for (String part : List.of(request.leaveType(), request.startTime().toString(), request.endTime().toString(), request.reason())) {
                byte[] bytes = part.getBytes(StandardCharsets.UTF_8);
                digest.update(java.nio.ByteBuffer.allocate(4).putInt(bytes.length).array());
                digest.update(bytes);
            }
            fingerprint = digest.digest();
        } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
        jdbc.queryForObject("SELECT id FROM org_employee WHERE id=? FOR UPDATE", Long.class, employeeId);
        var previous = jdbc.query("SELECT id, request_fingerprint, created_at FROM oa_leave_application WHERE applicant_id=? AND request_id=?", (rs, n) ->
                Map.of("id", rs.getLong(1), "fingerprint", rs.getBytes(2), "created", rs.getObject(3, java.time.LocalDateTime.class)), employeeId, request.requestId());
        if (!previous.isEmpty()) {
            var row = previous.getFirst();
            if (!MessageDigest.isEqual((byte[]) row.get("fingerprint"), fingerprint)) throw new LeaveException(409, "IDEMPOTENCY_KEY_REUSED", "请求标识已用于其他申请", Map.of());
            return receipt((long) row.get("id"), (java.time.LocalDateTime) row.get("created"));
        }
        long hours;
        try { hours = LeaveRules.durationHours(request.leaveType(), request.startTime(), request.endTime(), Instant.now()); LeaveRules.checkReason(request.reason()); }
        catch (IllegalArgumentException e) { if ("startTimeInPast".equals(e.getMessage())) throw new LeaveException(400, "START_TIME_IN_PAST", "开始时间不能早于当前时间", Map.of("startTime", "请选择未来时间")); throw invalid(e.getMessage()); }
        List<ApproverDirectory.Approver> people;
        try { people = approvers.resolveLeaveApprovers(employeeId, hours); }
        catch (IllegalStateException e) { throw new LeaveException(422, e.getMessage(), "无法确定审批人，请联系管理员", Map.of()); }
        // Until legacy states have a verified migration, overlapping legacy rows fail closed.
        var overlaps = jdbc.query("SELECT process_instance_id FROM oa_leave_application WHERE applicant_id=? AND start_at < ? AND end_at > ?", (rs, n) -> rs.getString(1), employeeId, request.endTime().toLocalDateTime(), request.startTime().toLocalDateTime());
        for (var instance : overlaps) {
            if (instance == null || runtime.createProcessInstanceQuery().processInstanceId(instance).count() != 0) throw new LeaveException(409, "LEAVE_TIME_OVERLAP", "请假时间重叠", Map.of());
            var outcome = history.createHistoricVariableInstanceQuery().processInstanceId(instance).variableName("leaveOutcome").singleResult();
            if (outcome != null && ("REJECTED".equals(outcome.getValue()) || "WITHDRAWN".equals(outcome.getValue()))) continue;
            // No trustworthy outcome means legacy or incomplete data, so fail closed.
            throw new LeaveException(409, "LEAVE_TIME_OVERLAP", "请假时间重叠", Map.of());
        }
        var keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("INSERT INTO oa_leave_application(applicant_id,start_at,end_at,reason,leave_type,request_id,request_fingerprint) VALUES(?,?,?,?,?,?,?)", java.sql.Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1, employeeId); statement.setObject(2, request.startTime().toLocalDateTime()); statement.setObject(3, request.endTime().toLocalDateTime());
            statement.setString(4, request.reason()); statement.setString(5, request.leaveType()); statement.setString(6, request.requestId()); statement.setBytes(7, fingerprint);
            return statement;
        }, keys);
        long id = java.util.Objects.requireNonNull(keys.getKey()).longValue();
        var vars = new HashMap<String,Object>();
        vars.put("firstApprover", people.getFirst().employeeNo());
        vars.put("secondApprover", people.size() > 1 ? people.get(1).employeeNo() : null);
        var process = runtime.startProcessInstanceByKey("oaLeaveV1", "leave:" + id, vars);
        jdbc.update("UPDATE oa_leave_application SET process_instance_id=? WHERE id=?", process.getId(), id);
        var created = jdbc.queryForObject("SELECT created_at FROM oa_leave_application WHERE id=?", java.time.LocalDateTime.class, id);
        return receipt(id, created);
    }

    private Receipt receipt(long id, java.time.LocalDateTime created) { return new Receipt(Long.toString(id), created.atOffset(java.time.ZoneOffset.ofHours(8)).toString()); }
    private LeaveException invalid(String field) { return new LeaveException(400, "INVALID_ARGUMENT", "请求参数无效", Map.of(field == null ? "request" : field, "请检查字段")); }
}
