package com.yuma.oa.modules.personnel.domain;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/** 三类表单共用受理入口；不适用的字段必须省略或为 null，避免静默丢弃内容。 */
public record StaffApplicationRequest(String overtimeType, OffsetDateTime startTime, OffsetDateTime endTime,
        LocalDate effectiveDate, String reason, String workSummary, String handoverPlan, String requestId) {
    public static final ZoneOffset BUSINESS_OFFSET = ZoneOffset.ofHours(8);
    private static final Set<String> OVERTIME_TYPES = Set.of("WORKDAY", "REST_DAY", "PUBLIC_HOLIDAY");

    /** 不含“现在”的结构校验：已成功提交的原请求在日期过去后仍能幂等重放。 */
    public StaffApplicationRequest normalized(StaffApplicationType type) {
        try {
            if (requestId == null || !UUID.fromString(requestId).toString().equals(requestId)) throw new IllegalArgumentException();
        } catch (IllegalArgumentException e) { throw invalid("requestId", "请提供规范的小写 UUID"); }
        switch (type) {
            case OVERTIME -> {
                if (overtimeType == null || !OVERTIME_TYPES.contains(overtimeType)) throw invalid("overtimeType", "请选择有效加班类型");
                hour(startTime, "startTime"); hour(endTime, "endTime");
                if (!endTime.isAfter(startTime)) throw invalid("endTime", "结束时间必须晚于开始时间");
                absent(effectiveDate, "effectiveDate"); absent(workSummary, "workSummary"); absent(handoverPlan, "handoverPlan");
            }
            case REGULARIZATION -> {
                dateRequired(); absentOvertime(); absent(reason, "reason"); absent(handoverPlan, "handoverPlan");
            }
            case RESIGNATION -> { dateRequired(); absentOvertime(); absent(workSummary, "workSummary"); }
        }
        return new StaffApplicationRequest(overtimeType, startTime, endTime, effectiveDate,
                text(reason, "reason", 500, type != StaffApplicationType.REGULARIZATION),
                text(workSummary, "workSummary", 2000, type == StaffApplicationType.REGULARIZATION),
                text(handoverPlan, "handoverPlan", 2000, false), requestId);
    }

    public void validateNewSubmission(Instant now, LocalDate hireDate) {
        if (startTime != null && startTime.toInstant().isBefore(now)) throw new BusinessException(ErrorCode.START_TIME_IN_PAST);
        if (effectiveDate != null) {
            if (effectiveDate.isBefore(now.atOffset(BUSINESS_OFFSET).toLocalDate())) throw invalid("effectiveDate", "期望日期不能早于北京时间今天");
            if (hireDate != null && effectiveDate.isBefore(hireDate)) throw invalid("effectiveDate", "期望日期不能早于入职日期");
        }
    }

    public static String comment(String action, String comment) {
        if (!"APPROVE".equals(action) && !"REJECT".equals(action)) throw invalid("action", "仅支持同意或驳回");
        return text(comment, "comment", 500, "REJECT".equals(action));
    }

    private void dateRequired() {
        if (effectiveDate == null) throw invalid("effectiveDate", "请选择期望日期");
        if (effectiveDate != null && (effectiveDate.getYear() < 1000 || effectiveDate.getYear() > 9999)) throw invalid("effectiveDate", "日期超出支持范围");
    }
    private void absentOvertime() { absent(overtimeType, "overtimeType"); absent(startTime, "startTime"); absent(endTime, "endTime"); }
    private static void absent(Object value, String field) { if (value != null) throw invalid(field, "此类申请不支持该字段"); }
    private static void hour(OffsetDateTime value, String field) {
        if (value == null || !BUSINESS_OFFSET.equals(value.getOffset()) || value.getMinute() != 0 || value.getSecond() != 0
                || value.getNano() != 0 || value.getYear() < 1000 || value.getYear() > 9999) throw invalid(field, "请使用 +08:00 时区整点时间");
    }
    private static String text(String value, String field, int limit, boolean required) {
        String result = value == null ? null : value.strip();
        boolean empty = result == null || result.codePoints().allMatch(c -> Character.isWhitespace(c) || Character.isSpaceChar(c));
        if (required && empty) throw invalid(field, "此字段必填且不能仅含空白");
        if (result != null && result.codePointCount(0, result.length()) > limit) throw invalid(field, "最多 " + limit + " 个 Unicode 码点");
        return empty ? null : result;
    }
    private static BusinessException invalid(String field, String message) { return new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of(field, message)); }
}
