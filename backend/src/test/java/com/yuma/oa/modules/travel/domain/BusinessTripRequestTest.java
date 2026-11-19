package com.yuma.oa.modules.travel.domain;

import java.time.Instant;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class BusinessTripRequestTest {
    private static final Instant NOW = Instant.parse("2030-01-01T00:00:00Z");
    private static final OffsetDateTime START = OffsetDateTime.parse("2030-01-02T09:00:00+08:00");
    private BusinessTripRequest request(String type, String from, String to, String purpose) {
        return new BusinessTripRequest(type, from, to, START, START.plusHours(72), null, purpose, null, null);
    }
    @Test void validatesConfirmedRequiredFields() {
        assertThat(request("CUSTOMER_VISIT", "上海", "北京", "客户拜访").validate(NOW)).isEqualTo(72);
        assertThatThrownBy(() -> request("OTHER", " ", "北京", "拜访").validate(NOW)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> request("OTHER", "上海", "", "拜访").validate(NOW)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> request("OTHER", "上海", "北京", " ").validate(NOW)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> request("UNKNOWN", "上海", "北京", "拜访").validate(NOW)).isInstanceOf(IllegalArgumentException.class);
    }
}
