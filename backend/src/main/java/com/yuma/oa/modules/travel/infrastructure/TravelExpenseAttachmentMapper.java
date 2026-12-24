package com.yuma.oa.modules.travel.infrastructure;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.yuma.oa.modules.travel.application.TravelExpenseAttachmentService.Metadata;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Options;

@Mapper
public interface TravelExpenseAttachmentMapper extends BaseMapper<TravelExpenseAttachment> {
    /** 查询报销草稿的申请人。 */
    @Select("SELECT applicant_id FROM oa_travel_expense_draft WHERE id=#{draftId}")
    Long owner(long draftId);

    /** 锁定草稿并读取申请人，串行化同一草稿下的上传操作。 */
    @Select("SELECT applicant_id FROM oa_travel_expense_draft WHERE id=#{draftId} AND process_instance_id IS NULL FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    Long lockOwner(long draftId);

    /** 按上传时间和主键稳定排序，返回附件元数据。 */
    @Select("SELECT id,original_name AS name,byte_size FROM oa_travel_expense_attachment WHERE draft_id=#{draftId} ORDER BY created_at,id")
    List<Metadata> list(long draftId);

    /** 统计当前草稿已有的附件数。 */
    @Select("SELECT COUNT(*) FROM oa_travel_expense_attachment WHERE draft_id=#{draftId}")
    long count(long draftId);

    /** 只返回指定员工有权下载的附件文件名。 */
    @Select("SELECT f.original_name FROM oa_travel_expense_attachment f JOIN oa_travel_expense_draft d ON d.id=f.draft_id WHERE f.id=#{id} AND d.applicant_id=#{employeeId}")
    String findOwnedName(String id, long employeeId);
}
