package com.yuma.oa.modules.expense.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.yuma.oa.common.exception.BusinessException;
import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ExpenseRequestTest {
    private final String requestId = UUID.randomUUID().toString();

    @Test
    void normalizesAmountAndTypeForRetries() {
        var first = request("10", "  办公用品  ").validated();
        var retry = request("10.00", "办公用品").validated();
        assertThat(first).isEqualTo(retry);
        assertThat(first.requestedAmount()).isEqualTo(new BigDecimal("10.00"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1.00", "0.001", "10000000000000000"})
    void rejectsAmountOutsideStorageAndBusinessLimits(String amount) {
        assertThatThrownBy(() -> request(amount, "办公用品").validated())
                .isInstanceOfSatisfying(BusinessException.class,
                        failure -> assertThat(failure.fields()).containsKey("requestedAmount"));
    }

    @Test
    void rejectsBlankTypeAndNonCanonicalRequestId() {
        assertThatThrownBy(() -> request("10", "  ").validated())
                .isInstanceOfSatisfying(BusinessException.class,
                        failure -> assertThat(failure.fields()).containsKey("expenseType"));
        assertThatThrownBy(() -> new ExpenseRequest(2L, BigDecimal.TEN, "办公用品", "1-1-1-1-1").validated())
                .isInstanceOfSatisfying(BusinessException.class,
                        failure -> assertThat(failure.fields()).containsKey("requestId"));
    }

    private ExpenseRequest request(String amount, String type) {
        return new ExpenseRequest(2L, new BigDecimal(amount), type, requestId);
    }
}
