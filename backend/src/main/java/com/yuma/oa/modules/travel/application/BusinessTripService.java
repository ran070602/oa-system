package com.yuma.oa.modules.travel.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yuma.oa.modules.leave.application.LeaveException;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.travel.domain.BusinessTripRequest;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class BusinessTripService {
    private final JdbcTemplate jdbc;
    private final RuntimeService runtime;
    private final ApproverDirectory approvers;
    private final OccupiedPeriods periods;
    private final ObjectMapper mapper;

    public record Receipt(String applicationId, String submittedAt) {}

    @Transactional
    public Receipt submit(long employeeId, BusinessTripRequest request) {
        try {
            if (request.requestId() == null || !UUID.fromString(request.requestId()).toString().equals(request.requestId())) throw new IllegalArgumentException();
        } catch (IllegalArgumentException e) { throw invalid("requestId"); }
        byte[] fingerprint = fingerprint(request);
        jdbc.queryForObject("SELECT id FROM org_employee WHERE id=? FOR UPDATE", Long.class, employeeId);
        var existing = jdbc.query("SELECT id,request_fingerprint,created_at FROM oa_business_trip WHERE applicant_id=? AND request_id=?",
                (rs,n) -> new Object[]{rs.getLong(1),rs.getBytes(2),rs.getObject(3,java.time.LocalDateTime.class)}, employeeId, request.requestId());
        if (!existing.isEmpty()) {
            var row = existing.getFirst();
            if (!MessageDigest.isEqual((byte[]) row[1], fingerprint)) throw new LeaveException(409,"IDEMPOTENCY_KEY_REUSED","请求标识已用于其他申请",Map.of());
            return receipt((long)row[0], (java.time.LocalDateTime)row[2]);
        }
        long hours;
        try { hours = request.validate(Instant.now()); }
        catch (IllegalArgumentException e) { throw invalid(e.getMessage()); }
        java.util.List<ApproverDirectory.Approver> people;
        try { people = approvers.resolveLeaveApprovers(employeeId, hours); }
        catch (IllegalStateException e) { throw new LeaveException(422,e.getMessage(),"无法确定审批人，请联系管理员",Map.of()); }
        periods.check(employeeId, request.startTime().toLocalDateTime(), request.endTime().toLocalDateTime());
        var keys = new GeneratedKeyHolder();
        jdbc.update(connection -> {
            var statement = connection.prepareStatement("INSERT INTO oa_business_trip(applicant_id,business_type,departure_city,destination_city,start_at,end_at,estimated_amount,purpose,remark,request_id,request_fingerprint) VALUES(?,?,?,?,?,?,?,?,?,?,?)", java.sql.Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1,employeeId); statement.setString(2,request.businessType());
            statement.setString(3,request.departureCity()); statement.setString(4,request.destinationCity());
            statement.setObject(5,request.startTime().toLocalDateTime()); statement.setObject(6,request.endTime().toLocalDateTime());
            statement.setBigDecimal(7,request.estimatedAmount()); statement.setString(8,request.purpose());
            statement.setString(9,request.remark()); statement.setString(10,request.requestId()); statement.setBytes(11,fingerprint);
            return statement;
        },keys);
        long id = java.util.Objects.requireNonNull(keys.getKey()).longValue();
        var vars = new HashMap<String,Object>();
        vars.put("firstApprover",people.getFirst().employeeNo());
        vars.put("secondApprover",people.size()>1 ? people.get(1).employeeNo() : null);
        var process = runtime.startProcessInstanceByKey("oaBusinessTripV1", "trip:"+id, vars);
        jdbc.update("UPDATE oa_business_trip SET process_instance_id=? WHERE id=?",process.getId(),id);
        var created = jdbc.queryForObject("SELECT created_at FROM oa_business_trip WHERE id=?",java.time.LocalDateTime.class,id);
        return receipt(id,created);
    }

    private byte[] fingerprint(BusinessTripRequest request) {
        try {
            var data = mapper.writeValueAsString(new Object[]{request.businessType(), request.departureCity(), request.destinationCity(),
                    request.startTime(), request.endTime(), request.estimatedAmount(), request.purpose(), request.remark()});
            return MessageDigest.getInstance("SHA-256").digest(data.getBytes(StandardCharsets.UTF_8));
        } catch (com.fasterxml.jackson.core.JsonProcessingException | java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
    private Receipt receipt(long id, java.time.LocalDateTime created) {
        return new Receipt(Long.toString(id),created.atOffset(java.time.ZoneOffset.ofHours(8)).toString());
    }
    private LeaveException invalid(String field) { return new LeaveException(400,"INVALID_ARGUMENT","请求参数无效",Map.of(field,"请检查字段")); }
}
