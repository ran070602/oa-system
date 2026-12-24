package com.yuma.oa.modules.personnel.infrastructure;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDate;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import lombok.Setter;

@Getter
@RequiredArgsConstructor
@TableName("oa_staff_application")
public class StaffApplicationInsert {
    @Setter @TableId(type = IdType.AUTO) private Long id;
    private final long applicantId;
    private final String businessType;
    private final String overtimeType;
    private final LocalDateTime startAt;
    private final LocalDateTime endAt;
    private final LocalDate effectiveDate;
    private final String reason;
    private final String workSummary;
    private final String handoverPlan;
    private final String requestId;
    private final byte[] requestFingerprint;
}
