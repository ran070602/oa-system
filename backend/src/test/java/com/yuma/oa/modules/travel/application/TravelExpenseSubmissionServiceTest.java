package com.yuma.oa.modules.travel.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.organization.infrastructure.ApplicantLockMapper;
import com.yuma.oa.modules.travel.infrastructure.TravelExpenseDraftMapper;
import java.time.LocalDateTime;
import java.util.Map;
import java.util.UUID;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.runtime.ProcessInstance;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

/** 报销无论时长均先直属负责人、再财务复核。 */
class TravelExpenseSubmissionServiceTest {

    private static final long EMPLOYEE_ID = 3L;
    private static final long DRAFT_ID = 5L;

    private TravelExpenseDraftMapper drafts;
    private RuntimeService runtime;
    private ApproverDirectory approvers;
    private TravelExpenseSubmissionService service;

    @BeforeEach
    void setUp() {
        drafts = mock(TravelExpenseDraftMapper.class);
        runtime = mock(RuntimeService.class);
        approvers = mock(ApproverDirectory.class);
        // 真实容器里的 ObjectMapper 由 Spring Boot 注册了 JavaTimeModule；替身必须同样注册，
        // 否则指纹计算会因 OffsetDateTime 无法序列化而失败
        var mapper = new ObjectMapper().registerModule(new JavaTimeModule());
        service = new TravelExpenseSubmissionService(drafts, mock(ApplicantLockMapper.class), runtime, approvers, mapper);
    }

    @Test
    void 报销产生直属负责人和财务两级待办() {
        var requestId = UUID.randomUUID().toString();
        stubDraft(81, requestId);
        when(approvers.resolveApprovers(EMPLOYEE_ID, ApproverDirectory.ApprovalType.TRAVEL_EXPENSE)).thenReturn(java.util.List.of(new ApproverDirectory.Approver(2L, "E002", "fixture"), new ApproverDirectory.Approver(12L, "E012", "fixture")));
        var process = mock(ProcessInstance.class);
        when(process.getId()).thenReturn("proc-1");
        when(runtime.startProcessInstanceByKey(anyString(), anyString(), any())).thenReturn(process);

        var receipt = service.submit(EMPLOYEE_ID, DRAFT_ID, requestId);

        assertThat(receipt.applicationId()).isEqualTo(String.valueOf(DRAFT_ID));

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Map<String, Object>> vars = ArgumentCaptor.forClass(Map.class);
        verify(runtime).startProcessInstanceByKey(eq("oaTravelExpenseV1"), eq("expense:" + DRAFT_ID), vars.capture());
        assertThat(vars.getValue())
                .as("第一级为直属负责人")
                .containsEntry("firstApprover", "E002")
                .as("第二级为财务复核")
                .containsEntry("secondApprover", "E012");
    }

    /** 造一份「未提交」的草稿行，并让提交路径上的查询都命中替身。 */
    private void stubDraft(long durationHours, String requestId) {
        var start = LocalDateTime.of(2026, 11, 2, 9, 0);
        when(drafts.lockDraft(DRAFT_ID)).thenReturn(new TravelExpenseDraftMapper.DraftRowForSubmission(
                EMPLOYEE_ID, "OTHER", start, start.plusHours(durationHours), null, "上海行程交通住宿",
                null, requestId, new byte[32], null));
        when(drafts.submittedAt(DRAFT_ID)).thenReturn(LocalDateTime.of(2026, 11, 16, 12, 0));
        when(drafts.markSubmitted(eq(DRAFT_ID), anyString(), anyString(), any())).thenReturn(1);
    }
}
