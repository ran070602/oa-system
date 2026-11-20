package com.yuma.oa.modules.leave.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.leave.domain.LeaveRules;
import com.yuma.oa.modules.leave.infrastructure.LeaveApplicationInsert;
import com.yuma.oa.modules.leave.infrastructure.LeaveApplicationMapper;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.organization.infrastructure.ApplicantLockMapper;
import com.yuma.oa.modules.travel.application.OccupiedPeriods;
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
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class LeaveSubmissionService {
    private final LeaveApplicationMapper applications;
    private final ApplicantLockMapper applicants;
    private final RuntimeService runtime;
    private final ApproverDirectory approvers;
    private final OccupiedPeriods periods;

    public record Request(String leaveType, @com.fasterxml.jackson.annotation.JsonFormat(shape = com.fasterxml.jackson.annotation.JsonFormat.Shape.STRING) OffsetDateTime startTime,
                          @com.fasterxml.jackson.annotation.JsonFormat(shape = com.fasterxml.jackson.annotation.JsonFormat.Shape.STRING) OffsetDateTime endTime,
                          String reason, String requestId) {}
    public record Receipt(String applicationId, String submittedAt) {}

    /** 锁定申请人员工行，处理幂等重试和时段冲突后在同一事务中创建申请与流程。 */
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
        applicants.requireLock(employeeId);
        var previous = applications.findRequest(employeeId, request.requestId());
        if (previous != null) {
            if (!MessageDigest.isEqual(previous.requestFingerprint(), fingerprint)) {
                throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED);
            }
            return receipt(previous.id(), previous.createdAt());
        }
        long hours;
        try { hours = LeaveRules.durationHours(request.leaveType(), request.startTime(), request.endTime(), Instant.now()); LeaveRules.checkReason(request.reason()); }
        catch (IllegalArgumentException e) { if ("startTimeInPast".equals(e.getMessage())) throw new BusinessException(ErrorCode.START_TIME_IN_PAST, Map.of("startTime", "请选择未来时间")); throw invalid(e.getMessage()); }
        var people = approvers.resolveLeaveApprovers(employeeId, hours);
        periods.check(employeeId, request.startTime().toLocalDateTime(), request.endTime().toLocalDateTime());
        var application = new LeaveApplicationInsert(employeeId, request.startTime().toLocalDateTime(), request.endTime().toLocalDateTime(),
                request.reason(), request.leaveType(), request.requestId(), fingerprint);
        applications.insert(application);
        long id = java.util.Objects.requireNonNull(application.getId());
        var vars = new HashMap<String,Object>();
        vars.put("firstApprover", people.getFirst().employeeNo());
        vars.put("secondApprover", people.size() > 1 ? people.get(1).employeeNo() : null);
        var process = runtime.startProcessInstanceByKey("oaLeaveV1", "leave:" + id, vars);
        applications.linkProcess(id, process.getId());
        var created = applications.createdAt(id);
        return receipt(id, created);
    }

    /** 按统一时区构造申请受理回执。 */
    private Receipt receipt(long id, java.time.LocalDateTime created) { return new Receipt(Long.toString(id), created.atOffset(java.time.ZoneOffset.ofHours(8)).toString()); }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field == null ? "request" : field, "请检查字段")); }
}
