package com.yuma.oa.modules.travel.domain;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;

/**
 * 提交审批时对报销单内容的复核口径：字段与出差一致的部分直接复用确认过的规则。
 *
 * <p>报销单由草稿接口创建，提交审批只带上草稿 ID 与幂等键，因此本 record 的字段由服务端从草稿行还原，
 * 提交方无法绕过这些校验把不合规内容送进流程。报销对应的是已经发生的行程，所以时间允许过去
 * （{@code allowPast = true}，与出差相反）。
 */
public record TravelExpenseRequest(String businessType, OffsetDateTime startTime, OffsetDateTime endTime,
        BigDecimal requestedAmount, String purpose, String requestId) {

    /** 校验已确认的报销内容规则，返回时长小时数供审批人解析使用。 */
    public long validate(Instant now) {
        if (businessType == null || !BusinessTripRequest.TYPES.contains(businessType)) throw new IllegalArgumentException("businessType");
        if (purpose == null || purpose.isBlank()) throw new IllegalArgumentException("purpose");
        if (purpose.getBytes(StandardCharsets.UTF_8).length > 65535) throw new IllegalArgumentException("purpose");
        TravelRules.optionalAmount(requestedAmount);
        return TravelRules.hours(startTime, endTime, now, true);
    }
}
