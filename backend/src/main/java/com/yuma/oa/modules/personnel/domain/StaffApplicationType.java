package com.yuma.oa.modules.personnel.domain;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.organization.application.ApproverDirectory.ApprovalType;

public enum StaffApplicationType {
    OVERTIME("overtime", ApprovalType.OVERTIME),
    REGULARIZATION("regularization", ApprovalType.REGULARIZATION),
    RESIGNATION("resignation", ApprovalType.RESIGNATION);

    public final String businessType;
    public final ApprovalType approvalType;

    StaffApplicationType(String businessType, ApprovalType approvalType) {
        this.businessType = businessType;
        this.approvalType = approvalType;
    }

    public static StaffApplicationType fromPath(String type) {
        for (var candidate : values()) if (candidate.businessType.equals(type)) return candidate;
        throw new BusinessException(ErrorCode.NOT_FOUND);
    }
}
