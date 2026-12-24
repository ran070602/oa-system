package com.yuma.oa.modules.travel.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class TravelRulesTest {
    private static final Instant NOW = Instant.parse("2030-01-01T00:00:00Z");
    private static final OffsetDateTime START = OffsetDateTime.parse("2030-01-02T09:00:00+08:00");

    @Test void durationUsesHoursAndRoundsDisplayOnly() {
        assertThat(TravelRules.hours(START, START.plusHours(71), NOW, false)).isEqualTo(71);
        assertThat(TravelRules.days(8)).isEqualByComparingTo("0.3");
        assertThat(TravelRules.days(72)).isEqualByComparingTo("3.0");
    }

    @Test void tripRejectsPastButExpenseAllowsIt() {
        assertThatThrownBy(() -> TravelRules.hours(START, START.plusHours(1), START.toInstant().plusSeconds(1), false)).isInstanceOf(IllegalArgumentException.class);
        assertThat(TravelRules.hours(START, START.plusHours(1), START.toInstant().plusSeconds(1), true)).isEqualTo(1);
        assertThatThrownBy(() -> TravelRules.hours(START.plusMinutes(1), START.plusHours(1), NOW, false)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> TravelRules.hours(START, START, NOW, false)).isInstanceOf(IllegalArgumentException.class);
    }

    @Test void amountIsOptionalPositiveAndAtMostTwoDecimals() {
        TravelRules.optionalAmount(null);
        TravelRules.optionalAmount(new BigDecimal("0.01"));
        assertThatThrownBy(() -> TravelRules.optionalAmount(BigDecimal.ZERO)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> TravelRules.optionalAmount(new BigDecimal("1.001"))).isInstanceOf(IllegalArgumentException.class);
    }
}
