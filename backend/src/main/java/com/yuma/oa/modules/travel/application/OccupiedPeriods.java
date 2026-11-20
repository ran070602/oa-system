package com.yuma.oa.modules.travel.application;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.HistoryService;
import org.flowable.engine.RuntimeService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** 调用方须持有申请人员工行锁，直至业务申请和流程一同提交。 */
@Component
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class OccupiedPeriods {
    private final JdbcTemplate jdbc;
    private final RuntimeService runtime;
    private final HistoryService history;

    /** 在申请人行锁内检查请假和出差时段冲突，排除已驳回或撤回的申请。 */
    public void check(long applicantId, LocalDateTime start, LocalDateTime end) {
        for (String table : new String[]{"oa_leave_application", "oa_business_trip"}) {
            var processes = jdbc.query("SELECT process_instance_id FROM " + table
                    + " WHERE applicant_id=? AND start_at < ? AND end_at > ?",
                    (rs, n) -> rs.getString(1), applicantId, end, start);
            for (String process : processes) {
                if (process != null && runtime.createProcessInstanceQuery().processInstanceId(process).count() == 0) {
                    var outcome = history.createHistoricVariableInstanceQuery().processInstanceId(process)
                            .variableName("leaveOutcome").singleResult();
                    if (outcome != null && ("REJECTED".equals(outcome.getValue()) || "WITHDRAWN".equals(outcome.getValue()))) continue;
                }
                throw new BusinessException(ErrorCode.LEAVE_TIME_OVERLAP);
            }
        }
    }
}
