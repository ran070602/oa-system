package com.yuma.oa.modules.travel.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;

/** 出差和差旅报销共用的时间及金额规则。 */
public final class TravelRules {
    private TravelRules() {}

    /** 校验行程起止时间，按业务场景决定是否允许过去时间。 */
    public static long hours(OffsetDateTime start, OffsetDateTime end, Instant now, boolean allowPast) {
        requireHour(start, "startTime");
        requireHour(end, "endTime");
        if (!end.isAfter(start)) throw new IllegalArgumentException("endTime");
        if (!allowPast && start.toInstant().isBefore(now)) throw new IllegalArgumentException("startTimeInPast");
        return Duration.between(start, end).toHours();
    }

    /** 按每天 24 小时换算行程天数。 */
    public static BigDecimal days(long hours) {
        if (hours <= 0) throw new IllegalArgumentException("hours");
        return BigDecimal.valueOf(hours).divide(BigDecimal.valueOf(24), 1, RoundingMode.HALF_UP);
    }

    /** 校验可选金额的范围和小数位。 */
    public static void optionalAmount(BigDecimal amount) {
        if (amount != null && (amount.signum() <= 0 || amount.scale() > 2 || amount.precision() - amount.scale() > 16)) {
            throw new IllegalArgumentException("amount");
        }
    }

    /** 校验行程时间使用约定的时区偏移和整点精度。 */
    private static void requireHour(OffsetDateTime value, String field) {
        if (value == null || !ZoneOffset.ofHours(8).equals(value.getOffset()) || value.getMinute() != 0
                || value.getSecond() != 0 || value.getNano() != 0) throw new IllegalArgumentException(field);
    }
}
