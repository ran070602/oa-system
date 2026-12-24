package com.yuma.oa.modules.travel.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.organization.infrastructure.ApplicantLockMapper;
import com.yuma.oa.modules.travel.domain.BusinessTripRequest;
import com.yuma.oa.modules.travel.infrastructure.BusinessTripInsert;
import com.yuma.oa.modules.travel.infrastructure.BusinessTripMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HashMap;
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
public class BusinessTripService {
    private final BusinessTripMapper applications;
    private final ApplicantLockMapper applicants;
    private final RuntimeService runtime;
    private final ApproverDirectory approvers;
    private final OccupiedPeriods periods;
    private final ObjectMapper mapper;

    public record Receipt(String applicationId, String submittedAt) {}

    /** 锁定申请人员工行，处理幂等重试和时段冲突后创建出差单及审批流程。 */
    @Transactional
    public Receipt submit(long employeeId, BusinessTripRequest request) {
        try {
            if (request.requestId() == null || !UUID.fromString(request.requestId()).toString().equals(request.requestId())) throw new IllegalArgumentException();
        } catch (IllegalArgumentException e) { throw invalid("requestId"); }
        byte[] fingerprint = fingerprint(request);
        applicants.requireLock(employeeId);
        var previous = applications.findRequest(employeeId, request.requestId());
        if (previous != null) {
            if (!MessageDigest.isEqual(previous.requestFingerprint(), fingerprint)) {
                throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED);
            }
            return receipt(previous.id(), previous.createdAt());
        }
        try { request.validate(Instant.now()); }
        catch (IllegalArgumentException e) { throw invalid(e.getMessage()); }
        var people = approvers.resolveApprovers(employeeId, ApproverDirectory.ApprovalType.BUSINESS_TRIP);
        periods.check(employeeId, request.startTime().toLocalDateTime(), request.endTime().toLocalDateTime());
        var application = new BusinessTripInsert(employeeId, request.businessType(), request.departureCity(), request.destinationCity(),
                request.startTime().toLocalDateTime(), request.endTime().toLocalDateTime(), request.estimatedAmount(),
                request.purpose(), request.remark(), request.requestId(), fingerprint);
        applications.insert(application);
        long id = java.util.Objects.requireNonNull(application.getId());
        var vars = new HashMap<String,Object>();
        vars.put("firstApprover",people.getFirst().employeeNo());
        vars.put("secondApprover",people.size()>1 ? people.get(1).employeeNo() : null);
        var process = runtime.startProcessInstanceByKey("oaBusinessTripV1", "trip:"+id, vars);
        applications.linkProcess(id, process.getId());
        var created = applications.createdAt(id);
        return receipt(id,created);
    }

    /** 计算用于区分幂等重试和同键换内容的出差表单指纹。 */
    private byte[] fingerprint(BusinessTripRequest request) {
        try {
            var data = mapper.writeValueAsString(new Object[]{request.businessType(), request.departureCity(), request.destinationCity(),
                    request.startTime(), request.endTime(), request.estimatedAmount(), request.purpose(), request.remark()});
            return MessageDigest.getInstance("SHA-256").digest(data.getBytes(StandardCharsets.UTF_8));
        } catch (com.fasterxml.jackson.core.JsonProcessingException | java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
    /** 按统一时区构造出差申请受理回执。 */
    private Receipt receipt(long id, java.time.LocalDateTime created) {
        return new Receipt(Long.toString(id),created.atOffset(java.time.ZoneOffset.ofHours(8)).toString());
    }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field,"请检查字段")); }
}
