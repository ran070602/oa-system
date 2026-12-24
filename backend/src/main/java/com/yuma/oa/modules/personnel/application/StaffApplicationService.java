package com.yuma.oa.modules.personnel.application;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.organization.infrastructure.ApplicantLockMapper;
import com.yuma.oa.modules.personnel.domain.StaffApplicationRequest;
import com.yuma.oa.modules.personnel.domain.StaffApplicationType;
import com.yuma.oa.modules.personnel.infrastructure.StaffApplicationInsert;
import com.yuma.oa.modules.personnel.infrastructure.StaffApplicationMapper;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class StaffApplicationService {
    private final StaffApplicationMapper applications;
    private final ApplicantLockMapper applicantLocks;
    private final ApproverDirectory approvers;
    private final RuntimeService runtime;
    private final ObjectMapper json;

    public record Receipt(String applicationId, String submittedAt) {}
    public record EstimatedNode(String nodeKey, String nodeName, String assigneeName) {}
    public record Preview(Long durationHours, List<EstimatedNode> estimatedNodes) {}

    @Transactional(readOnly = true)
    public Preview preview(StaffApplicationType type, long employeeId, StaffApplicationRequest request) {
        var normalized = request.normalized(type);
        checkNew(type, employeeId, normalized);
        var people = approvers.resolveApprovers(employeeId, type.approvalType);
        var nodes = new java.util.ArrayList<EstimatedNode>();
        for (int i = 0; i < people.size(); i++) nodes.add(new EstimatedNode(i == 0 ? "firstApproval" : "secondApproval",
                i == 0 ? "直属负责人审批" : "二级复核", people.get(i).name()));
        return new Preview(normalized.startTime() == null ? null : java.time.Duration.between(normalized.startTime(), normalized.endTime()).toHours(), List.copyOf(nodes));
    }

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public Receipt submit(StaffApplicationType type, long employeeId, StaffApplicationRequest request) {
        var normalized = request.normalized(type);
        byte[] fingerprint = fingerprint(normalized);
        applicantLocks.requireLock(employeeId);
        var employee = requireEmployee(employeeId);
        var previous = applications.previous(employeeId, type.businessType, normalized.requestId());
        if (previous != null) {
            if (!MessageDigest.isEqual(previous.requestFingerprint(), fingerprint)) throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED);
            return receipt(previous.id(), previous.createdAt());
        }
        normalized.validateNewSubmission(Instant.now(), employee.hireDate());
        checkOccupied(type, employeeId, normalized);
        var people = approvers.resolveApprovers(employeeId, type.approvalType);
        var row = new StaffApplicationInsert(employeeId, type.businessType, normalized.overtimeType(),
                normalized.startTime() == null ? null : normalized.startTime().toLocalDateTime(),
                normalized.endTime() == null ? null : normalized.endTime().toLocalDateTime(), normalized.effectiveDate(),
                normalized.reason(), normalized.workSummary(), normalized.handoverPlan(), normalized.requestId(), fingerprint);
        applications.insert(row);
        long id = java.util.Objects.requireNonNull(row.getId());
        var variables = new HashMap<String, Object>();
        variables.put("firstApprover", people.getFirst().employeeNo());
        variables.put("secondApprover", people.size() > 1 ? people.get(1).employeeNo() : null);
        variables.put("businessType", type.businessType);
        var process = runtime.startProcessInstanceByKey("oaStaffApplicationV1", type.businessType + ":" + id, variables);
        if (applications.link(id, process.getId()) != 1) throw new IllegalStateException("Application process link was not written");
        return receipt(id, applications.createdAt(id));
    }

    private void checkNew(StaffApplicationType type, long employeeId, StaffApplicationRequest request) {
        request.validateNewSubmission(Instant.now(), requireEmployee(employeeId).hireDate());
        checkOccupied(type, employeeId, request);
    }
    private StaffApplicationMapper.Employee requireEmployee(long employeeId) {
        var employee = applications.activeEmployee(employeeId);
        if (employee == null) throw new BusinessException(ErrorCode.FORBIDDEN);
        return employee;
    }
    private void checkOccupied(StaffApplicationType type, long employeeId, StaffApplicationRequest request) {
        if (applications.occupied(employeeId, type.businessType, request.startTime() == null ? null : request.startTime().toLocalDateTime(),
                request.endTime() == null ? null : request.endTime().toLocalDateTime()) > 0) {
            throw new BusinessException(type == StaffApplicationType.OVERTIME ? ErrorCode.OVERTIME_TIME_OVERLAP : ErrorCode.STAFF_APPLICATION_EXISTS);
        }
    }
    private byte[] fingerprint(StaffApplicationRequest request) {
        try { return MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(request)); }
        catch (JsonProcessingException | NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    private Receipt receipt(long id, LocalDateTime time) {
        return new Receipt(Long.toString(id), time.atOffset(StaffApplicationRequest.BUSINESS_OFFSET).toString());
    }
}
