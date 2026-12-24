package com.yuma.oa.modules.organization.infrastructure;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Options;

@Mapper
public interface ApplicantLockMapper {
    /** 为同一申请人串行化跨模块提交和草稿创建。 */
    @Select("SELECT id FROM org_employee WHERE id=#{employeeId} FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    Long lock(long employeeId);

    /** 确认申请人员工行已锁定，缺失时中止事务。 */
    default void requireLock(long employeeId) {
        if (lock(employeeId) == null) throw new org.springframework.dao.EmptyResultDataAccessException(1);
    }
}
