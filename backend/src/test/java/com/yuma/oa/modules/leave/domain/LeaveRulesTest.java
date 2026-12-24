package com.yuma.oa.modules.leave.domain;

import java.time.Instant;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;

class LeaveRulesTest {
    private static final Instant NOW = Instant.parse("2030-01-01T00:00:00Z");

    @Test void calculatesNaturalHoursAcrossDays() {
        var start = OffsetDateTime.parse("2030-01-02T09:00:00+08:00");
        assertThat(LeaveRules.durationHours("ANNUAL", start, start.plusHours(72), NOW)).isEqualTo(72);
        assertThat(LeaveRules.durationHours("SICK", start, start.plusHours(71), NOW)).isEqualTo(71);
    }

    @Test void rejectsWrongOffsetNonHourAndPast() {
        var start = OffsetDateTime.parse("2030-01-02T09:00:00+08:00");
        assertThatThrownBy(() -> LeaveRules.durationHours("SICK", start.plusMinutes(1), start.plusHours(1), NOW)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> LeaveRules.durationHours("SICK", start.withOffsetSameInstant(java.time.ZoneOffset.UTC), start.plusHours(1), NOW)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> LeaveRules.durationHours("SICK", start, start.plusHours(1), start.toInstant().plusSeconds(1))).isInstanceOf(IllegalArgumentException.class);
    }

    @Test void countsUnicodeCodePoints() {
        LeaveRules.checkReason("😀".repeat(500));
        assertThatThrownBy(() -> LeaveRules.checkReason("😀".repeat(501))).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> LeaveRules.checkReason(" ")).isInstanceOf(IllegalArgumentException.class);
    }
}
