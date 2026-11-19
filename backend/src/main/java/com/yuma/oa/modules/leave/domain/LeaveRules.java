package com.yuma.oa.modules.leave.domain;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Set;

/** Rules shared by submission and the non-binding approval preview. */
public final class LeaveRules {
    private static final Set<String> TYPES = Set.of("PERSONAL", "ANNUAL", "SICK", "COMPENSATORY");
    private static final ZoneOffset BEIJING = ZoneOffset.ofHours(8);

    private LeaveRules() {}

    public static long durationHours(String leaveType, OffsetDateTime start, OffsetDateTime end, Instant now) {
        if (leaveType == null || !TYPES.contains(leaveType)) throw new IllegalArgumentException("leaveType");
        checkHour(start, "startTime");
        checkHour(end, "endTime");
        if (!end.isAfter(start)) throw new IllegalArgumentException("endTime");
        if (start.toInstant().isBefore(now)) throw new IllegalArgumentException("startTimeInPast");
        return Duration.between(start, end).toHours();
    }

    public static void checkReason(String reason) {
        if (reason == null || reason.isBlank() || reason.codePointCount(0, reason.length()) > 500) {
            throw new IllegalArgumentException("reason");
        }
    }

    private static void checkHour(OffsetDateTime time, String field) {
        if (time == null || !BEIJING.equals(time.getOffset()) || time.getMinute() != 0
                || time.getSecond() != 0 || time.getNano() != 0) throw new IllegalArgumentException(field);
    }
}
