package com.yuma.oa.modules.approval.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;

/** 受控业务适配表。SQL 标识符只来自此枚举，不接收客户端表名。 */
public enum ApprovalBusiness {
    LEAVE("leave", "oa_leave_application", "oa_leave_event", false),
    TRIP("business-trip", "oa_business_trip", "oa_business_trip_event", false),
    TRAVEL_EXPENSE("travel-expense", "oa_travel_expense_draft", "oa_travel_expense_event", false),
    EXPENSE("expense", "oa_expense_application", "oa_expense_application_event", false),
    OVERTIME("overtime", "oa_staff_application", "oa_staff_application_event", true),
    REGULARIZATION("regularization", "oa_staff_application", "oa_staff_application_event", true),
    RESIGNATION("resignation", "oa_staff_application", "oa_staff_application_event", true);
    public final String code;
    public final String table;
    public final String eventTable;
    public final boolean typed;
    ApprovalBusiness(String code, String table, String eventTable, boolean typed) {
        this.code=code; this.table=table; this.eventTable=eventTable; this.typed=typed;
    }
    public static ApprovalBusiness from(String value) {
        for (var business : values()) if (business.code.equals(value)) return business;
        throw new BusinessException(ErrorCode.NOT_FOUND);
    }
}
