package com.oa.modules.organization.application;

import java.util.List;

public interface ApproverDirectory {
    record Approver(long employeeId, String employeeNo, String name) {}
    List<Approver> resolveLeaveApprovers(long applicantId, long durationHours);
}
