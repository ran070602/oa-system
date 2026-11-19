package com.yuma.oa.modules.travel.domain;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Set;

/** Fields whose meaning and validation have been confirmed for a business trip. */
public record BusinessTripRequest(String businessType, String departureCity, String destinationCity,
        OffsetDateTime startTime, OffsetDateTime endTime, BigDecimal estimatedAmount,
        String purpose, String remark, String requestId) {
    public static final Set<String> TYPES = Set.of("CUSTOMER_VISIT", "PROJECT_IMPLEMENTATION",
            "BUSINESS_NEGOTIATION", "MEETING_TRAINING", "INTERNAL_COLLABORATION", "OTHER");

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

    private static void required(String value, String name) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException(name);
    }
}
