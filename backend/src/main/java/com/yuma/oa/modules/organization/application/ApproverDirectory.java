package com.yuma.oa.modules.organization.application;

import java.util.List;

public interface ApproverDirectory {
    record Approver(long employeeId, String employeeNo, String name) {}
    /** 解析申请人的直属审批人，供单级流程使用。 */
    Approver resolveImmediateApprover(long applicantId);
    /** 按申请人组织关系和申请时长解析有序审批链。 */
    List<Approver> resolveLeaveApprovers(long applicantId, long durationHours);
}
