package com.yuma.oa.modules.travel.infrastructure;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import lombok.Setter;

/** 新增业务记录；自增主键回填到实体，审计时间使用数据库默认值。 */
@Getter
@RequiredArgsConstructor
@TableName("oa_business_trip")
public class BusinessTripInsert {
    @Setter
    @TableId(type = IdType.AUTO)
    private Long id;
    private final long applicantId;
    private final String businessType;
    private final String departureCity;
    private final String destinationCity;
    private final LocalDateTime startAt;
    private final LocalDateTime endAt;
    private final BigDecimal estimatedAmount;
    private final String purpose;
    private final String remark;
    private final String requestId;
    private final byte[] requestFingerprint;
}
