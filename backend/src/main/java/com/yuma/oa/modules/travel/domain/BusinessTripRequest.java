package com.yuma.oa.modules.travel.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Set;

/** 出差申请表单及其业务校验。 */
public record BusinessTripRequest(String businessType, String departureCity, String destinationCity,
        OffsetDateTime startTime, OffsetDateTime endTime, BigDecimal estimatedAmount,
        String purpose, String remark, String requestId) {
    public static final Set<String> TYPES = Set.of("CUSTOMER_VISIT", "PROJECT_IMPLEMENTATION",
            "BUSINESS_NEGOTIATION", "MEETING_TRAINING", "INTERNAL_COLLABORATION", "OTHER");

    /** 校验出差表单并返回用于解析审批人的行程小时数。 */
    public long validate(Instant now) {
        if (businessType == null || !TYPES.contains(businessType)) throw new IllegalArgumentException("businessType");
        required(departureCity, "departureCity");
        required(destinationCity, "destinationCity");
        required(purpose, "purpose");
        if (departureCity.codePointCount(0, departureCity.length()) > 255) throw new IllegalArgumentException("departureCity");
        if (destinationCity.codePointCount(0, destinationCity.length()) > 255) throw new IllegalArgumentException("destinationCity");
        if (purpose.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 65535) throw new IllegalArgumentException("purpose");
        if (remark != null && remark.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 65535) throw new IllegalArgumentException("remark");
        TravelRules.optionalAmount(estimatedAmount);
        return TravelRules.hours(startTime, endTime, now, false);
    }

    /** 校验必填文本并在失败时标识对应字段。 */
    private static void required(String value, String name) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException(name);
    }
}
