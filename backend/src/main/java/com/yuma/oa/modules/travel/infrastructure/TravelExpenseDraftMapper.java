package com.yuma.oa.modules.travel.infrastructure;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;
import org.apache.ibatis.annotations.Options;

@Mapper
public interface TravelExpenseDraftMapper extends BaseMapper<TravelExpenseDraftInsert> {
    record Existing(long id, byte[] requestFingerprint) {}

    /** 查询同一申请人的幂等键及原始内容指纹。 */
    @Select("SELECT id,request_fingerprint FROM oa_travel_expense_draft WHERE applicant_id=#{employeeId} AND request_id=#{requestId}")
    Existing findRequest(long employeeId, String requestId);

    record DraftRow(long id, String businessType, LocalDateTime startAt, LocalDateTime endAt,
                    BigDecimal requestedAmount, String purpose) {}

    /** 读取当前员工最近的 100 条报销草稿。 */
    @Select("SELECT id,business_type,start_at,end_at,requested_amount,purpose FROM oa_travel_expense_draft WHERE applicant_id=#{employeeId} ORDER BY id DESC LIMIT 100")
    List<DraftRow> list(long employeeId);

    /** 草稿行，用于还原待复核的报销内容。 */
    record DraftRowForSubmission(long applicantId, String businessType, LocalDateTime startAt, LocalDateTime endAt,
            BigDecimal requestedAmount, String purpose, String processInstanceId, String requestId,
            byte[] requestFingerprint, LocalDateTime submittedAt) {}

    /** 幂等键落在其他草稿上时用于判断能否复用原单。 */
    record Previous(long id, String processInstanceId, byte[] requestFingerprint, LocalDateTime submittedAt) {}

    /** 锁定草稿并读取提交审批所需的原始数据。 */
    @Select("""
            SELECT applicant_id,business_type,start_at,end_at,requested_amount,purpose,process_instance_id,request_id,request_fingerprint,submitted_at
            FROM oa_travel_expense_draft WHERE id=#{id} FOR UPDATE
            """)
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    DraftRowForSubmission lockDraft(long id);

    /** 锁定同一申请人已使用同一幂等键的其他草稿。 */
    @Select("""
            SELECT id,process_instance_id,request_fingerprint,submitted_at
            FROM oa_travel_expense_draft WHERE applicant_id=#{employeeId} AND request_id=#{requestId} AND id<>#{draftId} FOR UPDATE
            """)
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    Previous lockOtherRequest(long employeeId, String requestId, long draftId);

    /** 记录引擎流程关联和提交时使用的幂等键。 */
    @Update("""
            UPDATE oa_travel_expense_draft SET process_instance_id=#{processId},submitted_at=CURRENT_TIMESTAMP(3),
            request_id=#{requestId},request_fingerprint=#{fingerprint} WHERE id=#{id}
            """)
    int markSubmitted(long id, String processId, String requestId, byte[] fingerprint);

    /** 读取数据库记录的报销提交时间。 */
    @Select("SELECT submitted_at FROM oa_travel_expense_draft WHERE id=#{id}")
    LocalDateTime submittedAt(long id);

}
