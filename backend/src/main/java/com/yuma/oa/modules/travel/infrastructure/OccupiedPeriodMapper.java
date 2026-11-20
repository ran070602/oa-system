package com.yuma.oa.modules.travel.infrastructure;

import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;

@Mapper
public interface OccupiedPeriodMapper {
    /** 查询相交时段内的流程引用，调用方持有申请人员工锁。 */
    @Select("""
            <script>
            SELECT process_instance_id FROM
            <choose>
              <when test="businessTrip">oa_business_trip</when>
              <otherwise>oa_leave_application</otherwise>
            </choose>
            WHERE applicant_id=#{employeeId} AND start_at &lt; #{end} AND end_at &gt; #{start}
            </script>
            """)
    List<String> findOverlapping(long employeeId, LocalDateTime start, LocalDateTime end, boolean businessTrip);
}
