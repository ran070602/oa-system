package com.yuma.oa.modules.travel.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.organization.infrastructure.ApplicantLockMapper;
import com.yuma.oa.modules.travel.domain.TravelExpenseRequest;
import com.yuma.oa.modules.travel.infrastructure.TravelExpenseDraftMapper;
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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import com.yuma.oa.modules.travel.infrastructure.TravelExpenseDraftInsert;
import java.io.IOException;
import java.util.List;

/**
 * 把已有报销草稿提交进 Flowable 审批流程。
 *
 * <p>报销单由草稿接口先创建（附件也挂在草稿上），提交只做「草稿 → 审批中」的一次性状态跃迁，
 * 因此申请人、金额、时间等业务字段都从草稿行读取并复核，请求体只带草稿 ID 与幂等键。
 * 审批人规则：直属负责人后进行财务复核，申请人与两级办理人互不重复。
 * 审批人解析仍复用 {@link ApproverDirectory}，以获得一致的空值与自审拒绝校验。
 */
@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseSubmissionService {
    private final TravelExpenseDraftMapper drafts;
    private final ApplicantLockMapper applicants;
    private final RuntimeService runtime;
    private final ApproverDirectory approvers;
    private final ObjectMapper mapper;

    public record Receipt(String applicationId, String submittedAt) {}

    @Transactional(rollbackFor = IOException.class)
    public Receipt submitForm(long employeeId, TravelExpenseRequest request, List<MultipartFile> files,
                              TravelExpenseAttachmentService attachments) throws IOException {
        validateKey(request.requestId());
        if (files.size() > 5) throw invalid("attachments");
        var prepared = new java.util.ArrayList<TravelExpenseAttachmentService.Prepared>();
        for (var file : files) prepared.add(attachments.prepare(file));
        byte[] fingerprint = digest(new Object[]{"multipart-v1", fingerprint(request),
                prepared.stream().map(file -> new Object[]{file.name(), file.type(), sha256(file.bytes())}).toList()});
        applicants.requireLock(employeeId);
        var previous = drafts.lockOtherRequest(employeeId, request.requestId(), 0);
        if (previous != null) {
            if (previous.processInstanceId() != null && MessageDigest.isEqual(previous.requestFingerprint(), fingerprint)) {
                return receipt(previous.id(), previous.submittedAt());
            }
            throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED, "请求标识已用于其他报销单");
        }
        validateRequest(request);
        var application = new TravelExpenseDraftInsert(employeeId, request.businessType(), request.startTime().toLocalDateTime(),
                request.endTime().toLocalDateTime(), request.requestedAmount(), request.purpose(), request.requestId(), fingerprint);
        drafts.insert(application);
        long id = java.util.Objects.requireNonNull(application.getId());
        for (var file : prepared) attachments.store(id, file);
        return start(employeeId, id, request.requestId(), fingerprint);
    }

    /** 依次锁定申请人和草稿，复核归属及幂等键后发起报销审批。 */
    @Transactional
    public Receipt submit(long employeeId, long draftId, String requestId) {
        validateKey(requestId);
        // 先锁员工行（与出差/请假同一把锁），同一员工的提交动作串行化，避免并发重复启动流程
        applicants.requireLock(employeeId);
        var draft = drafts.lockDraft(draftId);
        if (draft == null || draft.applicantId() != employeeId) throw new BusinessException(ErrorCode.NOT_FOUND, "报销单不存在");
        var request = new TravelExpenseRequest(draft.businessType(),draft.startAt().atOffset(ZoneOffset.ofHours(8)),
                draft.endAt().atOffset(ZoneOffset.ofHours(8)),draft.requestedAmount(),draft.purpose(),requestId);
        byte[] fingerprint = fingerprint(request);
        if (draft.processInstanceId() != null) {
            // 已提交：同请求标识且内容一致是重试，返回原回执；同标识换了内容或换了标识都按状态冲突拒绝
            if (requestId.equals(draft.requestId()) && MessageDigest.isEqual(draft.requestFingerprint(), fingerprint)) {
                return receipt(draftId, draft.submittedAt());
            }
            if (requestId.equals(draft.requestId())) throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED, "请求标识已用于其他报销单");
            throw new BusinessException(ErrorCode.APPLICATION_STATE_CHANGED, "报销单已提交审批");
        }
        // 幂等键在同一申请人范围内唯一（uk_expense_draft_request）。键落在别的草稿上时只有在「同内容且已提交」时才复用原单
        var row = drafts.lockOtherRequest(employeeId, requestId, draftId);
        if (row != null) {
            if (row.processInstanceId() != null && MessageDigest.isEqual(row.requestFingerprint(), fingerprint)) {
                return receipt(row.id(), row.submittedAt());
            }
            throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED, "请求标识已用于其他报销单");
        }
        validateRequest(request);
        return start(employeeId, draftId, requestId, fingerprint);
    }

    private Receipt start(long employeeId, long draftId, String requestId, byte[] fingerprint) {
        var people = approvers.resolveApprovers(employeeId, ApproverDirectory.ApprovalType.TRAVEL_EXPENSE);
        var vars = new HashMap<String,Object>();
        vars.put("firstApprover", people.getFirst().employeeNo());
        // 必须显式写入 null 而不是省略该键：BPMN 网关条件 `${secondApprover != null}` 依赖它存在
        vars.put("secondApprover", people.size() > 1 ? people.get(1).employeeNo() : null);
        var process = runtime.startProcessInstanceByKey("oaTravelExpenseV1", "expense:"+draftId, vars);
        // request_id/request_fingerprint 复用为提交幂等键：草稿创建幂等键与提交键同列，避免新增重复列
        if (drafts.markSubmitted(draftId, process.getId(), requestId, fingerprint) != 1) {
            throw new IllegalStateException("报销单流程关联写入失败");
        }
        var submittedAt = drafts.submittedAt(draftId);
        return receipt(draftId,submittedAt);
    }

    /** 内容指纹只覆盖报销内容、不含请求标识，用于区分「同一标识重试」与「同一标识换了内容」。 */
    private byte[] fingerprint(TravelExpenseRequest request) {
        return digest(new Object[]{request.businessType(), request.startTime(), request.endTime(),
                request.requestedAmount(), request.purpose()});
    }

    private byte[] digest(Object[] values) {
        try {
            var data = mapper.writeValueAsString(values);
            return sha256(data.getBytes(StandardCharsets.UTF_8));
        } catch (com.fasterxml.jackson.core.JsonProcessingException failure) {
            throw new IllegalStateException(failure);
        }
    }
    private byte[] sha256(byte[] bytes) {
        try { return MessageDigest.getInstance("SHA-256").digest(bytes); }
        catch (java.security.NoSuchAlgorithmException failure) { throw new IllegalStateException(failure); }
    }
    private void validateKey(String requestId) {
        try {
            if (requestId == null || !UUID.fromString(requestId).toString().equals(requestId)) throw new IllegalArgumentException();
        } catch (IllegalArgumentException failure) { throw invalid("requestId"); }
    }

    private void validateRequest(TravelExpenseRequest request) {
        try { request.validate(Instant.now()); }
        catch (IllegalArgumentException failure) { throw invalid(failure.getMessage()); }
    }
    /** 返回报销申请及其原始提交时间，供同键重试复用。 */
    private Receipt receipt(long id, LocalDateTime submittedAt) {
        return new Receipt(Long.toString(id),submittedAt.atOffset(ZoneOffset.ofHours(8)).toString());
    }
    /** 构造带字段反馈的业务校验错误。 */
    private BusinessException invalid(String field) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field,"请检查字段")); }
}
