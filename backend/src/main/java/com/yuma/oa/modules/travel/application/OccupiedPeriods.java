package com.yuma.oa.modules.travel.application;

import com.yuma.oa.modules.leave.application.LeaveException;
import java.time.LocalDateTime;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.HistoryService;
import org.flowable.engine.RuntimeService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/** Caller must hold the applicant row lock until its application and process are committed. */
@Component
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class OccupiedPeriods {
    private final JdbcTemplate jdbc;
    private final RuntimeService runtime;
    private final HistoryService history;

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
                throw new LeaveException(409, "LEAVE_TIME_OVERLAP", "该时段已有请假或出差申请", Map.of());
            }
        }
    }
}
