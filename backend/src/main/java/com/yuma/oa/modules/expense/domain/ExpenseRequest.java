package com.yuma.oa.modules.expense.domain;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import java.util.UUID;

/** 普通费用报销申请。金额以人民币元为单位。 */
public record ExpenseRequest(Long budgetDepartmentId, BigDecimal requestedAmount,
                             String expenseType, String requestId) {
    private static final BigDecimal AMOUNT_LIMIT = new BigDecimal("10000000000000000");

    public ExpenseRequest validated() {
        if (budgetDepartmentId == null || budgetDepartmentId <= 0) throw invalid("budgetDepartmentId");
        if (requestedAmount == null || requestedAmount.signum() <= 0
                || requestedAmount.scale() > 2 || requestedAmount.compareTo(AMOUNT_LIMIT) >= 0) {
            throw invalid("requestedAmount");
        }
        String type = expenseType == null ? "" : expenseType.strip();
        if (type.isBlank() || type.codePointCount(0, type.length()) > 64) throw invalid("expenseType");
        try {
            if (requestId == null || !UUID.fromString(requestId).toString().equals(requestId)) throw invalid("requestId");
        } catch (IllegalArgumentException failure) {
            throw invalid("requestId");
        }
        return new ExpenseRequest(budgetDepartmentId, requestedAmount.setScale(2, RoundingMode.UNNECESSARY), type, requestId);
    }

    private static BusinessException invalid(String field) {
        return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field, "请检查字段"));
    }
}
