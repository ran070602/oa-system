package com.yuma.oa.modules.travel.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.organization.infrastructure.ApplicantLockMapper;
import com.yuma.oa.modules.travel.domain.BusinessTripRequest;
import com.yuma.oa.modules.travel.domain.TravelRules;
import com.yuma.oa.modules.travel.infrastructure.TravelExpenseDraftInsert;
import com.yuma.oa.modules.travel.infrastructure.TravelExpenseDraftMapper;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseDraftService {
    private final TravelExpenseDraftMapper applications;
    private final ApplicantLockMapper applicants;
    private final com.fasterxml.jackson.databind.ObjectMapper mapper;
    public record Request(String businessType, OffsetDateTime startTime, OffsetDateTime endTime, BigDecimal requestedAmount, String purpose, String requestId) {}
    public record Draft(String id, String businessType, String startTime, String endTime, BigDecimal requestedAmount, String purpose) {}

    /** 按主键倒序查询当前申请人的最近报销草稿。 */
    public java.util.List<Draft> mine(long employeeId) {
        var offset = java.time.ZoneOffset.ofHours(8);
        return applications.list(employeeId).stream()
                .map(row -> new Draft(Long.toString(row.id()), row.businessType(), row.startAt().atOffset(offset).toString(),
                        row.endAt().atOffset(offset).toString(), row.requestedAmount(), row.purpose()))
                .toList();
    }

    /** 在申请人员工锁内校验幂等键并创建报销草稿。 */
    @Transactional
    public String create(long employeeId, Request request) {
        try { if (request.requestId() == null || !java.util.UUID.fromString(request.requestId()).toString().equals(request.requestId())) throw new IllegalArgumentException(); }
        catch (IllegalArgumentException failure) { throw invalid("requestId"); }
        byte[] fingerprint;
        try {
            var data = mapper.writeValueAsString(new Object[]{request.businessType(),request.startTime(),request.endTime(),request.requestedAmount(),request.purpose()});
            fingerprint = java.security.MessageDigest.getInstance("SHA-256").digest(data.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        } catch (com.fasterxml.jackson.core.JsonProcessingException | java.security.NoSuchAlgorithmException failure) { throw new IllegalStateException(failure); }
        applicants.requireLock(employeeId);
        var previous = applications.findRequest(employeeId, request.requestId());
        if (previous != null) {
            if (!java.security.MessageDigest.isEqual(previous.requestFingerprint(), fingerprint)) {
                throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED, "请求标识已用于其他草稿");
            }
            return Long.toString(previous.id());
        }
        if (request.businessType() == null || !BusinessTripRequest.TYPES.contains(request.businessType())) throw invalid("businessType");
        if (request.purpose() == null || request.purpose().isBlank()) throw invalid("purpose");
        if (request.purpose().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 65535) throw invalid("purpose");
        try { TravelRules.hours(request.startTime(),request.endTime(),Instant.now(),true); TravelRules.optionalAmount(request.requestedAmount()); }
        catch (IllegalArgumentException failure) { throw invalid(failure.getMessage()); }
        var application = new TravelExpenseDraftInsert(employeeId, request.businessType(), request.startTime().toLocalDateTime(),
                request.endTime().toLocalDateTime(), request.requestedAmount(), request.purpose(), request.requestId(), fingerprint);
        applications.insert(application);
        return java.util.Objects.requireNonNull(application.getId()).toString();
    }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field,"请检查字段")); }
}
