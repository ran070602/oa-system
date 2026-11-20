package com.yuma.oa.modules.leave.domain;

import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Set;

/** 请假提交与审批预览共用的校验规则。 */
public final class LeaveRules {
    private static final Set<String> TYPES = Set.of("PERSONAL", "ANNUAL", "SICK", "COMPENSATORY");
    private static final ZoneOffset BEIJING = ZoneOffset.ofHours(8);

    private LeaveRules() {}

    /** 校验请假类型及整点时间范围并计算小时数。 */
    public static long durationHours(String leaveType, OffsetDateTime start, OffsetDateTime end, Instant now) {
        if (leaveType == null || !TYPES.contains(leaveType)) throw new IllegalArgumentException("leaveType");
        checkHour(start, "startTime");
        checkHour(end, "endTime");
        if (!end.isAfter(start)) throw new IllegalArgumentException("endTime");
        if (start.toInstant().isBefore(now)) throw new IllegalArgumentException("startTimeInPast");
        return Duration.between(start, end).toHours();
    }

    /** 校验请假原因可写入业务表。 */
    public static void checkReason(String reason) {
        if (reason == null || reason.isBlank() || reason.codePointCount(0, reason.length()) > 500) {
            throw new IllegalArgumentException("reason");
        }
    }

    /** 校验请假时间使用约定的时区偏移和整点精度。 */
    private static void checkHour(OffsetDateTime time, String field) {
        if (time == null || !BEIJING.equals(time.getOffset()) || time.getMinute() != 0
                || time.getSecond() != 0 || time.getNano() != 0) throw new IllegalArgumentException(field);
    }
}
