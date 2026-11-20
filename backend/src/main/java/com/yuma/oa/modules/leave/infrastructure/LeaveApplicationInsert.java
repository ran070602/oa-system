package com.yuma.oa.modules.leave.infrastructure;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.LocalDateTime;
import lombok.Getter;
import lombok.RequiredArgsConstructor;
import lombok.Setter;

/** 新增业务记录；自增主键回填到实体，审计时间使用数据库默认值。 */
@Getter
@RequiredArgsConstructor
@TableName("oa_leave_application")
public class LeaveApplicationInsert {
    @Setter
    @TableId(type = IdType.AUTO)
    private Long id;
    private final long applicantId;
    private final LocalDateTime startAt;
    private final LocalDateTime endAt;
    private final String reason;
    private final String leaveType;
    private final String requestId;
    private final byte[] requestFingerprint;
}
