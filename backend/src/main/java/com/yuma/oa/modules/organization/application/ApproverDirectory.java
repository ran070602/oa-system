package com.yuma.oa.modules.organization.application;

import java.util.List;

public interface ApproverDirectory {
    record Approver(long employeeId, String employeeNo, String name) {}
    Approver resolveImmediateApprover(long applicantId);
    List<Approver> resolveLeaveApprovers(long applicantId, long durationHours);
}
