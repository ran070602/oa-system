package com.yuma.oa.modules.organization.application;

import java.util.List;

public interface ApproverDirectory {
    enum ApprovalType { BUSINESS_TRIP, TRAVEL_EXPENSE, EXPENSE, LEAVE, OVERTIME, REGULARIZATION, RESIGNATION }
    record Approver(long employeeId, String employeeNo, String name) {}
    /** 返回提交时确定的有序审批人；调用方必须把整个路径快照传给流程引擎。 */
    List<Approver> resolveApprovers(long applicantId, ApprovalType type);
    /** 解析申请人的直属审批人，供单级流程使用。 */
    Approver resolveImmediateApprover(long applicantId);
    /** 请假固定一级；保留时长参数兼容已有调用方，不再用于审批分级。 */
    List<Approver> resolveLeaveApprovers(long applicantId, long durationHours);
}
