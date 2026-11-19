package com.yuma.oa.modules.travel.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class TravelExpenseRequestTest {
    private static final Instant NOW = Instant.parse("2030-01-01T00:00:00Z");
    private static final OffsetDateTime START = OffsetDateTime.parse("2030-01-02T09:00:00+08:00");
    private static final String REQUEST_ID = "3f0d9c1e-5b2a-4c7d-8e9f-0a1b2c3d4e5f";

    private TravelExpenseRequest request(String type, OffsetDateTime start, OffsetDateTime end, BigDecimal amount, String purpose) {
        return new TravelExpenseRequest(type, start, end, amount, purpose, REQUEST_ID);
    }
    private TravelExpenseRequest request(String type, String purpose) {
        return request(type, START, START.plusHours(72), new BigDecimal("1200.50"), purpose);
    }

    @Test void validatesBusinessTypeAgainstConfirmedTripTypes() {
        for (String type : BusinessTripRequest.TYPES) assertThat(request(type, "客户拜访").validate(NOW)).isEqualTo(72);
        assertThatThrownBy(() -> request("UNKNOWN", "客户拜访").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("businessType");
        assertThatThrownBy(() -> request(null, "客户拜访").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("businessType");
    }

    @Test void purposeIsRequiredAndLimitedTo65535Utf8Bytes() {
        assertThatThrownBy(() -> request("OTHER", null).validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("purpose");
        assertThatThrownBy(() -> request("OTHER", " ").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("purpose");
        // 汉字按 UTF-8 每字 3 字节：21845 字正好 65535 字节，再多一个就超限
        assertThat(request("OTHER", "报".repeat(65535 / 3)).validate(NOW)).isEqualTo(72);
        assertThatThrownBy(() -> request("OTHER", "报".repeat(65535 / 3 + 1)).validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("purpose");
    }

    @Test void amountIsOptionalPositiveAndAtMostTwoDecimals() {
        assertThat(request("OTHER", START, START.plusHours(1), null, "报销").validate(NOW)).isEqualTo(1);
        assertThat(request("OTHER", START, START.plusHours(1), new BigDecimal("0.01"), "报销").validate(NOW)).isEqualTo(1);
        assertThatThrownBy(() -> request("OTHER", START, START.plusHours(1), BigDecimal.ZERO, "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("amount");
        assertThatThrownBy(() -> request("OTHER", START, START.plusHours(1), new BigDecimal("-1"), "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("amount");
        assertThatThrownBy(() -> request("OTHER", START, START.plusHours(1), new BigDecimal("1.001"), "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("amount");
    }

    @Test void timesMustBeWholeHoursWithPlusEightOffset() {
        assertThatThrownBy(() -> request("OTHER", START.plusMinutes(30), START.plusHours(2), null, "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("startTime");
        assertThatThrownBy(() -> request("OTHER", START, START.plusHours(2).plusSeconds(1), null, "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("endTime");
        assertThatThrownBy(() -> request("OTHER", START.withOffsetSameInstant(ZoneOffset.ofHours(9)), START.plusHours(2), null, "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("startTime");
        assertThatThrownBy(() -> request("OTHER", null, START.plusHours(2), null, "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("startTime");
    }

    @Test void endMustBeAfterStartAndPastTimeIsAllowed() {
        assertThatThrownBy(() -> request("OTHER", START, START, null, "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("endTime");
        assertThatThrownBy(() -> request("OTHER", START, START.minusHours(2), null, "报销").validate(NOW)).isInstanceOf(IllegalArgumentException.class).hasMessage("endTime");
        // 报销的是已发生行程：服务端时间晚于开始时间仍允许提交（与出差相反）
        assertThat(request("OTHER", START, START.plusHours(2), null, "报销").validate(START.toInstant().plusSeconds(86400))).isEqualTo(2);
    }
}
