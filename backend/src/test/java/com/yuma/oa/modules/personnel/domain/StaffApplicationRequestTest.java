package com.yuma.oa.modules.personnel.domain;

import com.yuma.oa.common.exception.BusinessException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
import static com.yuma.oa.modules.personnel.domain.StaffApplicationType.*;

class StaffApplicationRequestTest {
    private final OffsetDateTime start = OffsetDateTime.parse("2030-01-02T09:00:00+08:00");
    private StaffApplicationRequest overtime(String kind, OffsetDateTime from, OffsetDateTime to, String reason) {
        return new StaffApplicationRequest(kind, from, to, null, reason, null, null, UUID.randomUUID().toString());
    }
    @Test void supportsThreeDeclaredOvertimeTypesAndNormalizesText() {
        for (String type : new String[]{"WORKDAY", "REST_DAY", "PUBLIC_HOLIDAY"}) {
            var request = overtime(type, start, start.plusHours(3), "  发布保障  ").normalized(OVERTIME);
            assertThat(request.reason()).isEqualTo("发布保障");
            request.validateNewSubmission(start.toInstant(), null);
        }
    }
    @Test void rejectsWrongOffsetNonHourMissingAndReversedTimes() {
        assertInvalid(() -> overtime("WORKDAY", start.withOffsetSameInstant(java.time.ZoneOffset.UTC), start.plusHours(1), "test").normalized(OVERTIME), "startTime");
        assertInvalid(() -> overtime("WORKDAY", start.plusMinutes(1), start.plusHours(1), "test").normalized(OVERTIME), "startTime");
        assertInvalid(() -> overtime("WORKDAY", null, start, "test").normalized(OVERTIME), "startTime");
        assertInvalid(() -> overtime("WORKDAY", start, start, "test").normalized(OVERTIME), "endTime");
        assertInvalid(() -> overtime("OTHER", start, start.plusHours(1), "test").normalized(OVERTIME), "overtimeType");
    }
    @Test void rejectsPastOvertimeOnlyForNewSubmission() {
        var request = overtime("WORKDAY", start, start.plusHours(1), "test").normalized(OVERTIME);
        assertThatThrownBy(() -> request.validateNewSubmission(start.toInstant().plusSeconds(1), null))
                .isInstanceOfSatisfying(BusinessException.class, e -> assertThat(e.code()).isEqualTo("START_TIME_IN_PAST"));
    }
    @Test void unicodeLengthAndWhitespaceAreValidated() {
        assertThat(overtime("WORKDAY", start, start.plusHours(1), "😀".repeat(500)).normalized(OVERTIME).reason()).hasSize(1000);
        assertInvalid(() -> overtime("WORKDAY", start, start.plusHours(1), "😀".repeat(501)).normalized(OVERTIME), "reason");
        assertInvalid(() -> overtime("WORKDAY", start, start.plusHours(1), "\u00a0\u3000").normalized(OVERTIME), "reason");
    }
    @Test void regularizationRequiresDateAndSummaryAndRejectsOtherFormFields() {
        var request = new StaffApplicationRequest(null,null,null,LocalDate.of(2030,1,2),null,"工作总结",null,UUID.randomUUID().toString());
        assertThat(request.normalized(REGULARIZATION).workSummary()).isEqualTo("工作总结");
        assertInvalid(() -> new StaffApplicationRequest(null,null,null,null,null,"总结",null,request.requestId()).normalized(REGULARIZATION), "effectiveDate");
        assertInvalid(() -> new StaffApplicationRequest(null,null,null,request.effectiveDate(),null," ",null,request.requestId()).normalized(REGULARIZATION), "workSummary");
        assertInvalid(() -> new StaffApplicationRequest("WORKDAY",null,null,request.effectiveDate(),null,"总结",null,request.requestId()).normalized(REGULARIZATION), "overtimeType");
    }
    @Test void resignationRequiresReasonButAllowsAbsentHandover() {
        var request = new StaffApplicationRequest(null,null,null,LocalDate.of(2030,1,2),"个人原因",null," ",UUID.randomUUID().toString());
        assertThat(request.normalized(RESIGNATION).handoverPlan()).isNull();
        assertInvalid(() -> new StaffApplicationRequest(null,null,null,request.effectiveDate()," ",null,null,request.requestId()).normalized(RESIGNATION), "reason");
        assertInvalid(() -> new StaffApplicationRequest(null,null,null,request.effectiveDate(),"原因",null,"a".repeat(2001),request.requestId()).normalized(RESIGNATION), "handoverPlan");
    }
    @Test void dateChecksUseBeijingDayAndRecordedHireDate() {
        var request = new StaffApplicationRequest(null,null,null,LocalDate.of(2030,1,2),"原因",null,null,UUID.randomUUID().toString()).normalized(RESIGNATION);
        request.validateNewSubmission(Instant.parse("2030-01-01T16:00:00Z"), null);
        assertInvalid(() -> request.validateNewSubmission(Instant.parse("2030-01-02T16:00:00Z"), null), "effectiveDate");
        assertInvalid(() -> request.validateNewSubmission(Instant.parse("2030-01-01T00:00:00Z"), LocalDate.of(2030,1,3)), "effectiveDate");
    }
    @Test void decisionRequiresNonblankRejectionAndLimitsBothComments() {
        assertThat(StaffApplicationRequest.comment("APPROVE", null)).isNull();
        assertThat(StaffApplicationRequest.comment("REJECT", " 原因 ")).isEqualTo("原因");
        assertInvalid(() -> StaffApplicationRequest.comment("REJECT", "\u00a0 "), "comment");
        assertInvalid(() -> StaffApplicationRequest.comment("APPROVE", "x".repeat(501)), "comment");
        assertInvalid(() -> StaffApplicationRequest.comment("OTHER", null), "action");
    }
    @Test void uuidMustBeCanonicalAndApplicationTypeMustBeKnown() {
        assertInvalid(() -> new StaffApplicationRequest(null,null,null,LocalDate.of(2030,1,2),"原因",null,null,"1-1-1-1-1").normalized(RESIGNATION), "requestId");
        assertThatThrownBy(() -> StaffApplicationType.fromPath("leave")).isInstanceOf(BusinessException.class);
    }
    private void assertInvalid(Runnable action, String field) {
        assertThatThrownBy(action::run).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.code()).isEqualTo("INVALID_ARGUMENT"); assertThat(e.fields()).containsKey(field);
        });
    }
}
