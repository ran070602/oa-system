package com.yuma.oa.modules.travel.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.travel.domain.BusinessTripRequest;
import com.yuma.oa.modules.travel.domain.TravelRules;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseDraftService {
    private final JdbcTemplate jdbc;
    private final com.fasterxml.jackson.databind.ObjectMapper mapper;
    public record Request(String businessType, OffsetDateTime startTime, OffsetDateTime endTime, BigDecimal requestedAmount, String purpose, String requestId) {}
    public record Draft(String id, String businessType, String startTime, String endTime, BigDecimal requestedAmount, String purpose) {}

    /** 按主键倒序查询当前申请人的最近报销草稿。 */
    public java.util.List<Draft> mine(long employeeId) {
        return jdbc.query("SELECT id,business_type,start_at,end_at,requested_amount,purpose FROM oa_travel_expense_draft WHERE applicant_id=? ORDER BY id DESC LIMIT 100",(rs,n) ->
                new Draft(Long.toString(rs.getLong(1)),rs.getString(2),rs.getObject(3,java.time.LocalDateTime.class).atOffset(java.time.ZoneOffset.ofHours(8)).toString(),rs.getObject(4,java.time.LocalDateTime.class).atOffset(java.time.ZoneOffset.ofHours(8)).toString(),rs.getBigDecimal(5),rs.getString(6)),employeeId);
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
        jdbc.queryForObject("SELECT id FROM org_employee WHERE id=? FOR UPDATE",Long.class,employeeId);
        var previous = jdbc.query("SELECT id,request_fingerprint FROM oa_travel_expense_draft WHERE applicant_id=? AND request_id=?",(rs,n)->new Object[]{rs.getLong(1),rs.getBytes(2)},employeeId,request.requestId());
        if (!previous.isEmpty()) {
            if (!java.security.MessageDigest.isEqual((byte[])previous.getFirst()[1],fingerprint)) throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED, "请求标识已用于其他草稿");
            return previous.getFirst()[0].toString();
        }
        if (request.businessType() == null || !BusinessTripRequest.TYPES.contains(request.businessType())) throw invalid("businessType");
        if (request.purpose() == null || request.purpose().isBlank()) throw invalid("purpose");
        if (request.purpose().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 65535) throw invalid("purpose");
        try { TravelRules.hours(request.startTime(),request.endTime(),Instant.now(),true); TravelRules.optionalAmount(request.requestedAmount()); }
        catch (IllegalArgumentException failure) { throw invalid(failure.getMessage()); }
        var keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("INSERT INTO oa_travel_expense_draft(applicant_id,business_type,start_at,end_at,requested_amount,purpose,request_id,request_fingerprint) VALUES(?,?,?,?,?,?,?,?)",java.sql.Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1,employeeId); statement.setString(2,request.businessType());
            statement.setObject(3,request.startTime().toLocalDateTime()); statement.setObject(4,request.endTime().toLocalDateTime());
            statement.setBigDecimal(5,request.requestedAmount()); statement.setString(6,request.purpose()); statement.setString(7,request.requestId()); statement.setBytes(8,fingerprint); return statement;
        },keys);
        return java.util.Objects.requireNonNull(keys.getKey()).toString();
    }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field,"请检查字段")); }
}
