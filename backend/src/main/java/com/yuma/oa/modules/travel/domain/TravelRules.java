package com.yuma.oa.modules.travel.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

/** Time and amount rules shared by business trips and travel expenses. */
public final class TravelRules {
    private TravelRules() {}

    public static long hours(OffsetDateTime start, OffsetDateTime end, Instant now, boolean allowPast) {
        requireHour(start, "startTime");
        requireHour(end, "endTime");
        if (!end.isAfter(start)) throw new IllegalArgumentException("endTime");
        if (!allowPast && start.toInstant().isBefore(now)) throw new IllegalArgumentException("startTimeInPast");
        return Duration.between(start, end).toHours();
    }

    public static BigDecimal days(long hours) {
        if (hours <= 0) throw new IllegalArgumentException("hours");
        return BigDecimal.valueOf(hours).divide(BigDecimal.valueOf(24), 1, RoundingMode.HALF_UP);
    }

    public static void optionalAmount(BigDecimal amount) {
        if (amount != null && (amount.signum() <= 0 || amount.scale() > 2 || amount.precision() - amount.scale() > 16)) {
            throw new IllegalArgumentException("amount");
        }
    }

    private static void requireHour(OffsetDateTime value, String field) {
        if (value == null || !ZoneOffset.ofHours(8).equals(value.getOffset()) || value.getMinute() != 0
                || value.getSecond() != 0 || value.getNano() != 0) throw new IllegalArgumentException(field);
    }
}
