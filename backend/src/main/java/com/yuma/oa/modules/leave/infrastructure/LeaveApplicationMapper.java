package com.yuma.oa.modules.leave.infrastructure;

import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import java.time.LocalDateTime;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface LeaveApplicationMapper extends BaseMapper<LeaveApplicationInsert> {
    record Existing(long id, byte[] requestFingerprint, LocalDateTime createdAt) {}

    /** 查询同一申请人的幂等键及原始内容指纹。 */
    @Select("SELECT id,request_fingerprint,created_at FROM oa_leave_application WHERE applicant_id=#{employeeId} AND request_id=#{requestId}")
    Existing findRequest(long employeeId, String requestId);

    /** 关联同一事务内新启动的 Flowable 流程。 */
    @Update("UPDATE oa_leave_application SET process_instance_id=#{processId} WHERE id=#{id}")
    int linkProcess(long id, String processId);

    /** 读取数据库记录的申请受理时间。 */
    @Select("SELECT created_at FROM oa_leave_application WHERE id=#{id}")
    LocalDateTime createdAt(long id);
}
