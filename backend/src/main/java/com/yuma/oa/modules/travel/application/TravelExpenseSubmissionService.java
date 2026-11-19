package com.yuma.oa.modules.travel.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yuma.oa.modules.leave.application.LeaveException;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.travel.domain.TravelExpenseRequest;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * 把已有报销草稿提交进 Flowable 审批流程。
 *
 * <p>报销单由草稿接口先创建（附件也挂在草稿上），提交只做「草稿 → 审批中」的一次性状态跃迁，
 * 因此申请人、金额、时间等业务字段都从草稿行读取并复核，请求体只带草稿 ID 与幂等键。
 * 审批人规则：**单级审批，只有部门负责人**（申请人本人是部门负责人时为总部负责人），
 * 与请假的「按时长追加二级」**不同**——已确认的验收条件是 71/72/73 小时都只产生一级待办。
 * 审批人解析仍复用 {@link ApproverDirectory}，以获得一致的空值与自审拒绝校验。
 */
@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseSubmissionService {
    private final JdbcTemplate jdbc;
    private final RuntimeService runtime;
    private final ApproverDirectory approvers;
    private final ObjectMapper mapper;

    public record Receipt(String applicationId, String submittedAt) {}

    /** 草稿行，用于还原待复核的报销内容。 */
    private record DraftRow(long applicantId, String businessType, LocalDateTime startAt, LocalDateTime endAt,
            BigDecimal requestedAmount, String purpose, String processInstanceId, String requestId,
            byte[] requestFingerprint, LocalDateTime submittedAt) {}

    /** 幂等键落在其他草稿上时用于判断能否复用原单。 */
    private record Previous(long id, String processInstanceId, byte[] requestFingerprint, LocalDateTime submittedAt) {}

    @Transactional
    public Receipt submit(long employeeId, long draftId, String requestId) {
        try {
            if (requestId == null || !UUID.fromString(requestId).toString().equals(requestId)) throw new IllegalArgumentException();
        } catch (IllegalArgumentException failure) { throw invalid("requestId"); }
        // 先锁员工行（与出差/请假同一把锁），同一员工的提交动作串行化，避免并发重复启动流程
        jdbc.queryForObject("SELECT id FROM org_employee WHERE id=? FOR UPDATE", Long.class, employeeId);
        var rows = jdbc.query("SELECT applicant_id,business_type,start_at,end_at,requested_amount,purpose,process_instance_id,request_id,request_fingerprint,submitted_at FROM oa_travel_expense_draft WHERE id=? FOR UPDATE",
                (rs,n) -> new DraftRow(rs.getLong(1),rs.getString(2),rs.getObject(3,LocalDateTime.class),rs.getObject(4,LocalDateTime.class),
                        rs.getBigDecimal(5),rs.getString(6),rs.getString(7),rs.getString(8),rs.getBytes(9),rs.getObject(10,LocalDateTime.class)), draftId);
        if (rows.isEmpty() || rows.getFirst().applicantId() != employeeId) throw new LeaveException(404,"NOT_FOUND","报销单不存在",Map.of());
        var draft = rows.getFirst();
        var request = new TravelExpenseRequest(draft.businessType(),draft.startAt().atOffset(ZoneOffset.ofHours(8)),
                draft.endAt().atOffset(ZoneOffset.ofHours(8)),draft.requestedAmount(),draft.purpose(),requestId);
        byte[] fingerprint = fingerprint(request);
        if (draft.processInstanceId() != null) {
            // 已提交：同请求标识且内容一致是重试，返回原回执；同标识换了内容或换了标识都按状态冲突拒绝
            if (requestId.equals(draft.requestId()) && MessageDigest.isEqual(draft.requestFingerprint(), fingerprint)) {
                return receipt(draftId, draft.submittedAt());
            }
            if (requestId.equals(draft.requestId())) throw new LeaveException(409,"IDEMPOTENCY_KEY_REUSED","请求标识已用于其他报销单",Map.of());
            throw new LeaveException(409,"APPLICATION_STATE_CHANGED","报销单已提交审批",Map.of());
        }
        // 幂等键在同一申请人范围内唯一（uk_expense_draft_request）。键落在别的草稿上时只有在「同内容且已提交」时才复用原单
        var previous = jdbc.query("SELECT id,process_instance_id,request_fingerprint,submitted_at FROM oa_travel_expense_draft WHERE applicant_id=? AND request_id=? AND id<>? FOR UPDATE",
                (rs,n) -> new Previous(rs.getLong(1),rs.getString(2),rs.getBytes(3),rs.getObject(4,LocalDateTime.class)),
                employeeId,requestId,draftId);
        if (!previous.isEmpty()) {
            var row = previous.getFirst();
            if (row.processInstanceId() != null && MessageDigest.isEqual(row.requestFingerprint(), fingerprint)) {
                return receipt(row.id(), row.submittedAt());
            }
            throw new LeaveException(409,"IDEMPOTENCY_KEY_REUSED","请求标识已用于其他报销单",Map.of());
        }
        try { request.validate(Instant.now()); }
        catch (IllegalArgumentException failure) { throw invalid(failure.getMessage()); }
        ApproverDirectory.Approver approver;
        try { approver = approvers.resolveImmediateApprover(employeeId); }
        catch (IllegalStateException failure) { throw new LeaveException(422,failure.getMessage(),"无法确定审批人，请联系管理员",Map.of()); }
        var vars = new HashMap<String,Object>();
        vars.put("firstApprover", approver.employeeNo());
        // 必须显式写入 null 而不是省略该键：BPMN 网关条件 `${secondApprover != null}` 依赖它存在
        vars.put("secondApprover", null);
        var process = runtime.startProcessInstanceByKey("oaTravelExpenseV1", "expense:"+draftId, vars);
        // request_id/request_fingerprint 复用为提交幂等键：草稿创建幂等键与提交键同列，避免新增重复列
        jdbc.update("UPDATE oa_travel_expense_draft SET process_instance_id=?,submitted_at=CURRENT_TIMESTAMP(3),request_id=?,request_fingerprint=? WHERE id=?",
                process.getId(),requestId,fingerprint,draftId);
        var submittedAt = jdbc.queryForObject("SELECT submitted_at FROM oa_travel_expense_draft WHERE id=?",LocalDateTime.class,draftId);
        return receipt(draftId,submittedAt);
    }

    /** 内容指纹只覆盖报销内容、不含请求标识，用于区分「同一标识重试」与「同一标识换了内容」。 */
    private byte[] fingerprint(TravelExpenseRequest request) {
        try {
            var data = mapper.writeValueAsString(new Object[]{request.businessType(), request.startTime(), request.endTime(),
                    request.requestedAmount(), request.purpose()});
            return MessageDigest.getInstance("SHA-256").digest(data.getBytes(StandardCharsets.UTF_8));
        } catch (com.fasterxml.jackson.core.JsonProcessingException | java.security.NoSuchAlgorithmException failure) {
            throw new IllegalStateException(failure);
        }
    }
    private Receipt receipt(long id, LocalDateTime submittedAt) {
        return new Receipt(Long.toString(id),submittedAt.atOffset(ZoneOffset.ofHours(8)).toString());
    }
    private LeaveException invalid(String field) { return new LeaveException(400,"INVALID_ARGUMENT","请求参数无效",Map.of(field,"请检查字段")); }
}
