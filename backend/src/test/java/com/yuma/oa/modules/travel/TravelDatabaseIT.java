package com.yuma.oa.modules.travel;

import com.yuma.oa.modules.leave.application.LeaveSubmissionService;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.modules.travel.application.BusinessTripService;
import com.yuma.oa.modules.travel.application.BusinessTripActionService;
import com.yuma.oa.modules.travel.domain.BusinessTripRequest;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@EnabledIfEnvironmentVariable(named="OA_LEAVE_IT", matches="1")
class TravelDatabaseIT {
    @Autowired BusinessTripService trips;
    @Autowired BusinessTripActionService actions;
    @Autowired com.yuma.oa.modules.travel.infrastructure.BusinessTripQueryRepository queries;
    @Autowired LeaveSubmissionService leaves;
    @Autowired JdbcTemplate jdbc;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;
    @Autowired PlatformTransactionManager transactions;

    @DynamicPropertySource static void properties(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:" + Integer.getInteger("oa.it.mysql.port", 3306) + "/oa_auth_test");
        p.add("spring.datasource.username", () -> System.getenv("OA_AUTH_IT_USERNAME"));
        p.add("spring.datasource.password", () -> System.getenv("OA_AUTH_IT_PASSWORD"));
        p.add("flowable.database-schema-update", () -> "true");
        p.add("AUTH_JWT_SECRET", () -> java.util.Base64.getEncoder().encodeToString(new byte[32]));
        p.add("oa.auth.web-origin", () -> "http://localhost:5173");
    }

    @Test void tripRoutesAndBlocksLeaveAndRollsBack() {
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("oa_auth_test");
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(35000).withMinute(0).withSecond(0).withNano(0);
        String requestId = UUID.randomUUID().toString();
        String[] process = new String[1];
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var request = new BusinessTripRequest("CUSTOMER_VISIT", "上海", "北京", start, start.plusHours(72), null, "测试", null, requestId);
            var receipt = trips.submit(3, request);
            assertThat(trips.submit(3, request)).isEqualTo(receipt);
            process[0] = jdbc.queryForObject("SELECT process_instance_id FROM oa_business_trip WHERE id=?", String.class, Long.parseLong(receipt.applicationId()));
            assertThat(tasks.createTaskQuery().processInstanceId(process[0]).taskAssignee("E002").count()).isEqualTo(1);
            assertThatThrownBy(() -> leaves.submit(3, new LeaveSubmissionService.Request("PERSONAL", start, start.plusHours(1), "test", UUID.randomUUID().toString())))
                    .isInstanceOf(BusinessException.class);
            tasks.complete(tasks.createTaskQuery().processInstanceId(process[0]).singleResult().getId());
            assertThat(tasks.createTaskQuery().processInstanceId(process[0]).taskAssignee("E001").count()).isEqualTo(1);
            status.setRollbackOnly();
        });
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_business_trip WHERE request_id=?", Long.class, requestId)).isZero();
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(process[0]).count()).isZero();
    }

    @Test void leaveBlocksTripAndAdjacentTimeIsAllowed() {
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(36000).withMinute(0).withSecond(0).withNano(0);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            leaves.submit(3, new LeaveSubmissionService.Request("PERSONAL", start, start.plusHours(2), "test", UUID.randomUUID().toString()));
            var adjacent = new BusinessTripRequest("OTHER", "上海", "北京", start.plusHours(2), start.plusHours(3), null, "test", null, UUID.randomUUID().toString());
            assertThat(trips.submit(3, adjacent).applicationId()).isNotBlank();
            var overlapping = new BusinessTripRequest("OTHER", "上海", "北京", start.plusHours(1), start.plusHours(2), null, "test", null, UUID.randomUUID().toString());
            assertThatThrownBy(() -> trips.submit(3, overlapping)).isInstanceOf(BusinessException.class);
            status.setRollbackOnly();
        });
    }

    @Test void assignedApproversCanCompleteAndOthersCannot() {
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(37000).withMinute(0).withSecond(0).withNano(0);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var request = new BusinessTripRequest("OTHER", "上海", "北京", start, start.plusHours(72), null, "test", null, UUID.randomUUID().toString());
            var trip = trips.submit(3, request);
            var visible = queries.detail(Long.parseLong(trip.applicationId()),2,"E002",false,true,false);
            assertThat(visible.allowedActions()).containsExactly("APPROVE","REJECT","TRANSFER","ADD_SIGN_BEFORE","ADD_SIGN_AFTER");
            assertThat(queries.detail(Long.parseLong(trip.applicationId()),3,"E003",false,false,true).allowedActions()).containsExactly("WITHDRAW");
            assertThatThrownBy(() -> queries.detail(Long.parseLong(trip.applicationId()),5,"E005",false,true,false))
                    .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
            String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_business_trip WHERE id=?", String.class, Long.parseLong(trip.applicationId()));
            String task = tasks.createTaskQuery().processInstanceId(process).singleResult().getId();
            assertThatThrownBy(() -> actions.complete(task, 3, "E003", "员工", "APPROVE", null)).isInstanceOf(BusinessException.class);
            actions.complete(task, 2, "E002", "负责人", "APPROVE", null);
            String second = tasks.createTaskQuery().processInstanceId(process).singleResult().getId();
            assertThatThrownBy(() -> actions.complete(second, 1, "E001", "负责人", "REJECT", " ")).isInstanceOf(BusinessException.class);
            actions.complete(second, 1, "E001", "负责人", "APPROVE", null);
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(process).count()).isZero();
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_business_trip_event WHERE application_id=?", Long.class, Long.parseLong(trip.applicationId()))).isEqualTo(2);
            status.setRollbackOnly();
        });
    }

    @Test void concurrentLeaveAndTripCannotBothOccupyTheSamePeriod() throws Exception {
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(80000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(5000)).withMinute(0).withSecond(0).withNano(0);
        var gate = new java.util.concurrent.CountDownLatch(1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var leave = pool.submit(() -> {
                gate.await();
                try { leaves.submit(3, new LeaveSubmissionService.Request("PERSONAL", start, start.plusHours(2), "cross-business fixture", UUID.randomUUID().toString())); return "ok"; }
                catch (BusinessException failure) { return failure.code(); }
            });
            var trip = pool.submit(() -> {
                gate.await();
                try { trips.submit(3, new BusinessTripRequest("OTHER", "上海", "北京", start, start.plusHours(2), null, "cross-business fixture", null, UUID.randomUUID().toString())); return "ok"; }
                catch (BusinessException failure) { return failure.code(); }
            });
            gate.countDown();
            assertThat(java.util.List.of(leave.get(), trip.get())).containsExactlyInAnyOrder("ok", "LEAVE_TIME_OVERLAP");
        } finally { pool.shutdownNow(); }
    }

    @Test void concurrentFinalApprovalAndWithdrawalHaveOneWinner() throws Exception {
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(86000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(5000)).withMinute(0).withSecond(0).withNano(0);
        var request = new BusinessTripRequest("OTHER", "上海", "北京", start, start.plusHours(1), null, "decision-race fixture", null, UUID.randomUUID().toString());
        long id = Long.parseLong(trips.submit(3,request).applicationId());
        String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_business_trip WHERE id=?",String.class,id);
        actions.complete(tasks.createTaskQuery().processInstanceId(process).singleResult().getId(),2,"E002","fixture","APPROVE",null);
        String task = tasks.createTaskQuery().processInstanceId(process).singleResult().getId();
        var gate = new java.util.concurrent.CountDownLatch(1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var approval = pool.submit(() -> { gate.await(); try { actions.complete(task,1,"E001","负责人","APPROVE",null); return "ok"; } catch (BusinessException failure) { return failure.code(); } });
            var withdrawal = pool.submit(() -> { gate.await(); try { actions.withdraw(id,3,"员工"); return "ok"; } catch (BusinessException failure) { return failure.code(); } });
            gate.countDown();
            var results = java.util.List.of(approval.get(),withdrawal.get());
            assertThat(results.stream().filter("ok"::equals)).hasSize(1);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_business_trip_event WHERE application_id=?",Long.class,id)).isEqualTo(2);
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(process).count()).isZero();
        } finally { pool.shutdownNow(); }
    }
}
