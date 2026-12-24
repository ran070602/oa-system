package com.yuma.oa.modules.approval.infrastructure.flowable;

import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Options;

@Mapper
public interface FlowableTaskLockMapper {
    /** 在持有业务申请行锁后读取最新任务行，区分已消失任务与空受理人。 */
    @Select("SELECT ASSIGNEE_ FROM ACT_RU_TASK WHERE ID_=#{taskId} FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    List<String> lockAssignee(String taskId);
}
