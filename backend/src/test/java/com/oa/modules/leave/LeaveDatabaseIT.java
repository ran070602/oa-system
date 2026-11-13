package com.oa.modules.leave;

import com.oa.modules.leave.application.LeaveSubmissionService;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.List;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.spring.SpringProcessEngineConfiguration;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles("leave")
@EnabledIfEnvironmentVariable(named="OA_LEAVE_IT", matches="1")
class LeaveDatabaseIT {
    @Autowired LeaveSubmissionService service;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;
    @Autowired JdbcTemplate jdbc;
    @Autowired SpringProcessEngineConfiguration engine;
    @Autowired PlatformTransactionManager transactions;
    @Autowired com.oa.modules.organization.application.ApproverDirectory approvers;
    @Autowired org.springframework.test.web.servlet.MockMvc mvc;
    @Autowired com.fasterxml.jackson.databind.ObjectMapper json;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:3306/oa_auth_test");
        p.add("spring.datasource.username", () -> System.getenv("OA_AUTH_IT_USERNAME"));
        p.add("spring.datasource.password", () -> System.getenv("OA_AUTH_IT_PASSWORD"));
        p.add("flowable.database-schema-update", () -> "true");
        p.add("AUTH_JWT_SECRET", () -> java.util.Base64.getEncoder().encodeToString(new byte[32]));
        p.add("oa.auth.web-origin", () -> "http://localhost:5173");
    }

    @Test void createsAndRollsBackBothBusinessAndProcess() {
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("oa_auth_test");
        if ("1".equals(System.getenv("OA_LEAVE_IT_EXPECT_UTC"))) assertThat(java.time.ZoneId.systemDefault().getRules().getOffset(java.time.Instant.now())).isEqualTo(java.time.ZoneOffset.UTC);
        assertThat(jdbc.queryForObject("SELECT TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), NOW())", Integer.class)).isEqualTo(480);
        assertThat(engine.getTransactionManager()).isSameAs(transactions);
        javax.sql.DataSource source = engine.getDataSource();
        if (source instanceof org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy proxy) source = proxy.getTargetDataSource();
        assertThat(source).isSameAs(jdbc.getDataSource());
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(90).withMinute(0).withSecond(0).withNano(0);
        var request = new LeaveSubmissionService.Request("PERSONAL", start, start.plusHours(72), "integration fixture", UUID.randomUUID().toString());
        String[] processId = new String[1];
        assertThatThrownBy(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var receipt = service.submit(3, request);
            var repeated = service.submit(3, request);
            assertThat(repeated).isEqualTo(receipt);
            processId[0] = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(receipt.applicationId()));
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(processId[0]).count()).isEqualTo(1);
            assertThat(tasks.createTaskQuery().processInstanceId(processId[0]).taskAssignee("E002").count()).isEqualTo(1);
            assertThat(tasks.createTaskQuery().processInstanceId(processId[0]).taskAssignee("E003").count()).isZero();
            throw new IllegalStateException("rollback-probe");
        })).hasMessage("rollback-probe");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_leave_application WHERE applicant_id=3 AND request_id=?", Long.class, request.requestId())).isZero();
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(processId[0]).count()).isZero();
    }

    @Test void engineRoutesThresholdAndDepartmentManager() {
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(18000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(3000)).withMinute(0).withSecond(0).withNano(0);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var one = service.submit(3, new LeaveSubmissionService.Request("PERSONAL", start, start.plusHours(71), "route fixture", UUID.randomUUID().toString()));
            var two = service.submit(3, new LeaveSubmissionService.Request("ANNUAL", start.plusDays(4), start.plusDays(7), "route fixture", UUID.randomUUID().toString()));
            var lead = service.submit(2, new LeaveSubmissionService.Request("SICK", start, start.plusHours(72), "route fixture", UUID.randomUUID().toString()));
            var headOffice = service.submit(5, new LeaveSubmissionService.Request("SICK", start, start.plusHours(72), "route fixture", UUID.randomUUID().toString()));
            assertThat(approvers.resolveLeaveApprovers(5,72)).extracting(person -> person.employeeNo()).containsExactly("E001");
            String oneId = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(one.applicationId()));
            String twoId = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(two.applicationId()));
            String leadId = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(lead.applicationId()));
            String headOfficeId = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(headOffice.applicationId()));
            tasks.complete(tasks.createTaskQuery().processInstanceId(oneId).singleResult().getId());
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(oneId).count()).isZero();
            tasks.complete(tasks.createTaskQuery().processInstanceId(twoId).singleResult().getId());
            assertThat(tasks.createTaskQuery().processInstanceId(twoId).taskAssignee("E001").count()).isEqualTo(1);
            assertThat(tasks.createTaskQuery().processInstanceId(leadId).taskAssignee("E001").count()).isEqualTo(1);
            tasks.complete(tasks.createTaskQuery().processInstanceId(leadId).singleResult().getId());
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(leadId).count()).isZero();
            assertThat(tasks.createTaskQuery().processInstanceId(headOfficeId).taskAssignee("E001").count()).isEqualTo(1);
            tasks.complete(tasks.createTaskQuery().processInstanceId(headOfficeId).singleResult().getId());
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(headOfficeId).count()).isZero();
            status.setRollbackOnly();
        });
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(strings = {"REJECTED", "WITHDRAWN"})
    void onlyRecordedRejectedOrWithdrawnResultsReleaseTime(String finalOutcome) {
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(22000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(3000)).withMinute(0).withSecond(0).withNano(0);
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var request = new LeaveSubmissionService.Request("PERSONAL", start, start.plusHours(1), "outcome fixture", UUID.randomUUID().toString());
            var first = service.submit(3, request);
            String firstId = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(first.applicationId()));
            runtime.setVariable(firstId, "leaveOutcome", finalOutcome);
            tasks.complete(tasks.createTaskQuery().processInstanceId(firstId).singleResult().getId());
            var second = service.submit(3, new LeaveSubmissionService.Request("SICK", start, start.plusHours(1), "outcome fixture", UUID.randomUUID().toString()));
            String secondId = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(second.applicationId()));
            runtime.setVariable(secondId, "leaveOutcome", "APPROVED");
            tasks.complete(tasks.createTaskQuery().processInstanceId(secondId).singleResult().getId());
            assertThatThrownBy(() -> service.submit(3, new LeaveSubmissionService.Request("ANNUAL", start, start.plusHours(1), "outcome fixture", UUID.randomUUID().toString())))
                    .isInstanceOf(com.oa.modules.leave.application.LeaveException.class)
                    .extracting(e -> ((com.oa.modules.leave.application.LeaveException)e).code()).isEqualTo("LEAVE_TIME_OVERLAP");
            status.setRollbackOnly();
        });
    }

    @Test void authenticatedRequestsEnforceAssigneeAndConcurrentOverlap() throws Exception {
        String employee = login("demo.engineer", System.getenv("OA_LEAVE_IT_EMP_PASSWORD"));
        String manager = login("demo.techlead", System.getenv("OA_LEAVE_IT_MANAGER_PASSWORD"));
        String director = login("demo.director", System.getenv("OA_LEAVE_IT_DIRECTOR_PASSWORD"));
        String headquartersEmployee = login("demo.e005", System.getenv("OA_LEAVE_IT_HQ_PASSWORD"));
        var start = findUnoccupiedFixtureStart(1000, 10000, 25);
        String requestId = UUID.randomUUID().toString();
        var request = new LeaveSubmissionService.Request("PERSONAL", start, start.plusHours(72), "integration fixture", requestId);
        String body = json.writeValueAsString(java.util.Map.of("leaveType", request.leaveType(), "startTime", request.startTime().toString(), "endTime", request.endTime().toString(), "reason", request.reason(), "requestId", request.requestId()));
        var preview = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications/preview")
                .header("Authorization", "Bearer " + employee).contentType("application/json").content(body)).andReturn().getResponse();
        assertThat(preview.getStatus()).isEqualTo(200);
        assertThat(json.readTree(preview.getContentAsString()).path("data").path("durationHours").asLong()).isEqualTo(72);
        assertThat(json.readTree(preview.getContentAsString()).path("data").path("estimatedNodes").size()).isEqualTo(2);
        var headquartersPreview = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications/preview")
                .header("Authorization", "Bearer " + headquartersEmployee).contentType("application/json").content(body)).andReturn().getResponse();
        assertThat(headquartersPreview.getStatus()).isEqualTo(200);
        var headquartersNodes = json.readTree(headquartersPreview.getContentAsString()).path("data").path("estimatedNodes");
        assertThat(headquartersNodes.size()).isEqualTo(1);
        assertThat(headquartersNodes.get(0).path("assigneeName").asText()).isEqualTo("总部负责人");
        var invalidBody = json.writeValueAsBytes(java.util.Map.of("leaveType", "PERSONAL", "startTime", start.plusMinutes(1).toString(), "endTime", start.plusHours(2).toString()));
        var invalid = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications/preview")
                .header("Authorization", "Bearer " + employee).contentType("application/json").content(invalidBody)).andReturn().getResponse();
        assertThat(invalid.getStatus()).isEqualTo(400);
        assertThat(json.readTree(invalid.getContentAsString()).path("data").path("fieldErrors").path("startTime").asText()).isNotBlank();
        var unsupported = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications/preview")
                .header("Authorization", "Bearer " + director).contentType("application/json").content(body)).andReturn().getResponse();
        assertThat(unsupported.getStatus()).isEqualTo(422);
        assertThat(json.readTree(unsupported.getContentAsString()).path("code").asText()).isEqualTo("APPLICANT_APPROVAL_UNSUPPORTED");
        var first = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications")
                .header("Authorization", "Bearer " + employee).contentType("application/json").content(body)).andReturn().getResponse();
        assertThat(first.getStatus()).isEqualTo(200);
        var submittedAt = OffsetDateTime.parse(json.readTree(first.getContentAsString()).path("data").path("submittedAt").asText()).toInstant();
        assertThat(java.time.Duration.between(submittedAt, java.time.Instant.now()).abs()).isLessThan(java.time.Duration.ofMinutes(2));
        String applicationId = json.readTree(first.getContentAsString()).path("data").path("applicationId").asText();
        assertThat(applicationId).isNotBlank();
        var retry = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications")
                .header("Authorization", "Bearer " + employee).contentType("application/json").content(body)).andReturn().getResponse();
        assertThat(retry.getStatus()).isEqualTo(200);
        assertThat(json.readTree(retry.getContentAsString()).path("data").path("applicationId").asText()).isEqualTo(applicationId);
        var mismatch = json.writeValueAsBytes(java.util.Map.of("leaveType", request.leaveType(), "startTime", request.startTime().toString(), "endTime", request.endTime().toString(), "reason", "changed", "requestId", requestId));
        var mismatchResponse = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications")
                .header("Authorization", "Bearer " + employee).contentType("application/json").content(mismatch)).andReturn().getResponse();
        assertThat(mismatchResponse.getStatus()).isEqualTo(409);
        assertThat(json.readTree(mismatchResponse.getContentAsString()).path("code").asText()).isEqualTo("IDEMPOTENCY_KEY_REUSED");
        var unauthenticated = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/leave-applications")).andReturn().getResponse();
        assertThat(unauthenticated.getStatus()).isEqualTo(401);
        var mine = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/leave-applications")
                .header("Authorization", "Bearer " + employee)).andReturn().getResponse();
        assertThat(mine.getStatus()).isEqualTo(200);
        assertThat(json.readTree(mine.getContentAsString()).path("data").path("records").toString()).contains("\"applicationId\":\"" + applicationId + "\"");
        var adjacentBody = json.writeValueAsBytes(java.util.Map.of("leaveType", "SICK", "startTime", start.plusHours(72).toString(), "endTime", start.plusHours(73).toString(), "reason", "adjacent fixture", "requestId", UUID.randomUUID().toString()));
        var adjacent = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications")
                .header("Authorization", "Bearer " + employee).contentType("application/json").content(adjacentBody)).andReturn().getResponse();
        assertThat(adjacent.getStatus()).isEqualTo(200);
        var todo = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/approval-tasks")
                .param("scope", "todo").header("Authorization", "Bearer " + manager)).andReturn().getResponse();
        assertThat(todo.getStatus()).isEqualTo(200);
        var records = json.readTree(todo.getContentAsString()).path("data").path("records");
        assertThat(records.toString()).contains(applicationId);
        var target = java.util.stream.StreamSupport.stream(records.spliterator(), false)
                .filter(record -> applicationId.equals(record.path("applicationId").asText())).findFirst().orElseThrow();
        var taskCreated = OffsetDateTime.parse(target.path("taskCreatedAt").asText()).toInstant();
        assertThat(java.time.Duration.between(taskCreated, java.time.Instant.now()).abs()).isLessThan(java.time.Duration.ofMinutes(2));
        assertThat(OffsetDateTime.parse(target.path("startTime").asText())).isEqualTo(start);
        var other = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/approval-tasks")
                .param("scope", "todo").header("Authorization", "Bearer " + employee)).andReturn().getResponse();
        assertThat(other.getStatus()).isEqualTo(403);
        var directorTodo = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/approval-tasks")
                .param("scope", "todo").header("Authorization", "Bearer " + director)).andReturn().getResponse();
        assertThat(directorTodo.getStatus()).isEqualTo(200);
        assertThat(json.readTree(directorTodo.getContentAsString()).path("data").path("records").toString()).doesNotContain("\"applicationId\":\"" + applicationId + "\"");

        var concurrentStart = start.plusDays(10);
        var gate = new java.util.concurrent.CountDownLatch(1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            java.util.concurrent.Callable<Integer> submit = () -> {
                var input = new LeaveSubmissionService.Request("ANNUAL", concurrentStart, concurrentStart.plusHours(1), "concurrency fixture", UUID.randomUUID().toString());
                gate.await();
                return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications")
                        .header("Authorization", "Bearer " + employee).contentType("application/json").content(json.writeValueAsBytes(java.util.Map.of("leaveType", input.leaveType(), "startTime", input.startTime().toString(), "endTime", input.endTime().toString(), "reason", input.reason(), "requestId", input.requestId())))).andReturn().getResponse().getStatus();
            };
            var a=pool.submit(submit); var b=pool.submit(submit); gate.countDown();
            assertThat(List.of(a.get(),b.get())).containsExactlyInAnyOrder(200,409);
        } finally { pool.shutdownNow(); }
        var duplicateStart = start.plusDays(20);
        var duplicateId = UUID.randomUUID().toString();
        var duplicateBody = json.writeValueAsBytes(java.util.Map.of("leaveType", "SICK", "startTime", duplicateStart.toString(), "endTime", duplicateStart.plusHours(1).toString(), "reason", "idempotency fixture", "requestId", duplicateId));
        var sameGate = new java.util.concurrent.CountDownLatch(1);
        var samePool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            java.util.concurrent.Callable<org.springframework.mock.web.MockHttpServletResponse> submitSame = () -> {
                sameGate.await();
                return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications")
                        .header("Authorization", "Bearer " + employee).contentType("application/json").content(duplicateBody)).andReturn().getResponse();
            };
            var a = samePool.submit(submitSame); var b = samePool.submit(submitSame); sameGate.countDown();
            var firstResponse = a.get(); var secondResponse = b.get();
            assertThat(List.of(firstResponse.getStatus(), secondResponse.getStatus())).containsExactly(200,200);
            assertThat(json.readTree(firstResponse.getContentAsString()).path("data").path("applicationId").asText())
                    .isEqualTo(json.readTree(secondResponse.getContentAsString()).path("data").path("applicationId").asText());
        } finally { samePool.shutdownNow(); }
    }

    private String login(String name, String password) throws Exception {
        if (password == null) throw new IllegalStateException("Isolated fixture password missing");
        var response = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/login")
                .header("Origin", "http://localhost:5173").header("X-OA-CSRF", "1").contentType("application/json")
                .content(json.writeValueAsBytes(java.util.Map.of("loginName", name, "password", password)))).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        return json.readTree(response.getContentAsString()).path("data").path("accessToken").asText();
    }

    @Test void authenticationRefreshWorksWithBeijingDatabaseSession() throws Exception {
        String password = System.getenv("OA_LEAVE_IT_EMP_PASSWORD");
        if (password == null) throw new IllegalStateException("Isolated fixture password missing");
        var login = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/login")
                .header("Origin", "http://localhost:5173").header("X-OA-CSRF", "1").contentType("application/json")
                .content(json.writeValueAsBytes(java.util.Map.of("loginName", "demo.engineer", "password", password)))).andReturn().getResponse();
        assertThat(login.getStatus()).isEqualTo(200);
        var cookie = login.getCookie("oa_refresh");
        assertThat(cookie).isNotNull();
        var refresh = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/refresh")
                .header("Origin", "http://localhost:5173").header("X-OA-CSRF", "1").cookie(cookie)).andReturn().getResponse();
        assertThat(refresh.getStatus()).isEqualTo(200);
        var renewed = refresh.getCookie("oa_refresh");
        assertThat(renewed).isNotNull();
        assertThat(mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/logout")
                .header("Origin", "http://localhost:5173").header("X-OA-CSRF", "1").cookie(renewed)).andReturn().getResponse().getStatus()).isEqualTo(200);
    }

    @Test void secondLevelWithdrawAndDetailPermissions() throws Exception {
        String employee = login("demo.engineer", System.getenv("OA_LEAVE_IT_EMP_PASSWORD"));
        String manager = login("demo.techlead", System.getenv("OA_LEAVE_IT_MANAGER_PASSWORD"));
        String director = login("demo.director", System.getenv("OA_LEAVE_IT_DIRECTOR_PASSWORD"));
        String outsider = login("demo.e005", System.getenv("OA_LEAVE_IT_HQ_PASSWORD"));
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(28000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(3000)).withMinute(0).withSecond(0).withNano(0);
        String id = submitForTest(employee, start, 72);
        String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(id));
        String task = tasks.createTaskQuery().processInstanceId(process).taskAssignee("E002").singleResult().getId();
        assertThat(postDecision(director, task, "APPROVE", null)).isEqualTo(403);
        assertThat(tasks.createTaskQuery().taskId(task).count()).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_leave_event WHERE application_id=?", Long.class, id)).isZero();
        assertThat(postDecision(manager, task, "APPROVE", null)).isEqualTo(200);
        assertThat(postDecision(manager, task, "APPROVE", null)).isEqualTo(409);
        assertThat(tasks.createTaskQuery().processInstanceId(process).taskAssignee("E001").count()).isEqualTo(1);
        assertThat(getDetail(outsider,id).getStatus()).isEqualTo(403);
        var managerDetail = getDetail(manager,id);
        assertThat(managerDetail.getStatus()).isEqualTo(200);
        assertThat(json.readTree(managerDetail.getContentAsString()).path("data").path("currentTask").isNull()).isTrue();
        assertThat(getDetail(director,id).getStatus()).isEqualTo(200);
        var withdrawn = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications/"+id+"/withdraw").header("Authorization","Bearer "+employee)).andReturn().getResponse();
        assertThat(withdrawn.getStatus()).isEqualTo(200);
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(process).count()).isZero();
        var detail = getDetail(employee,id);
        assertThat(detail.getStatus()).isEqualTo(200);
        var data = json.readTree(detail.getContentAsString()).path("data");
        assertThat(data.path("application").path("status").asText()).isEqualTo("WITHDRAWN");
        assertThat(data.path("history").size()).isEqualTo(3);
        var done = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/approval-tasks").param("scope","done").param("size","100").header("Authorization","Bearer "+manager)).andReturn().getResponse();
        assertThat(done.getStatus()).isEqualTo(200);
        assertThat(done.getContentAsString()).contains("\"applicationId\":\""+id+"\"");
    }

    @Test void rejectionRequiresOpinionAndReleasesInterval() throws Exception {
        String employee = login("demo.engineer", System.getenv("OA_LEAVE_IT_EMP_PASSWORD"));
        String manager = login("demo.techlead", System.getenv("OA_LEAVE_IT_MANAGER_PASSWORD"));
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(32000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(3000)).withMinute(0).withSecond(0).withNano(0);
        String id = submitForTest(employee,start,1);
        String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(id));
        String task = tasks.createTaskQuery().processInstanceId(process).singleResult().getId();
        assertThat(postDecision(manager,task,"REJECT","　 ")).isEqualTo(400);
        assertThat(postDecision(manager,task,"REJECT","😀".repeat(501))).isEqualTo(400);
        assertThat(postDecision(manager,task,"REJECT","意见")).isEqualTo(200);
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(process).count()).isZero();
        var detail = getDetail(employee,id);
        assertThat(detail.getStatus()).isEqualTo(200);
        assertThat(json.readTree(detail.getContentAsString()).path("data").path("application").path("status").asText()).isEqualTo("REJECTED");
        assertThat(submitForTest(employee,start,1)).isNotEqualTo(id);
    }

    @Test void competingFinalApprovalAndWithdrawalHaveOneWinner() throws Exception {
        String employee = login("demo.engineer", System.getenv("OA_LEAVE_IT_EMP_PASSWORD"));
        String manager = login("demo.techlead", System.getenv("OA_LEAVE_IT_MANAGER_PASSWORD"));
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(36000 + java.util.concurrent.ThreadLocalRandom.current().nextInt(3000)).withMinute(0).withSecond(0).withNano(0);
        String id = submitForTest(employee,start,1);
        String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(id));
        String task = tasks.createTaskQuery().processInstanceId(process).singleResult().getId();
        var ready = new java.util.concurrent.CountDownLatch(1);
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var approve = pool.submit(() -> { ready.await(); return postDecision(manager,task,"APPROVE",null); });
            var withdraw = pool.submit(() -> { ready.await(); return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications/"+id+"/withdraw").header("Authorization","Bearer "+employee)).andReturn().getResponse().getStatus(); });
            ready.countDown();
            assertThat(List.of(approve.get(),withdraw.get())).containsExactlyInAnyOrder(200,409);
            assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_leave_event WHERE application_id=?", Long.class, id)).isEqualTo(1);
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(process).count()).isZero();
            assertThat(json.readTree(getDetail(employee,id).getContentAsString()).path("data").path("application").path("status").asText()).isIn("APPROVED","WITHDRAWN");
        } finally { pool.shutdownNow(); }
    }

    @Test void actionHttpEntryRollsBackEventAndEngineTogether() throws Exception {
        String employee = login("demo.engineer", System.getenv("OA_LEAVE_IT_EMP_PASSWORD"));
        String manager = login("demo.techlead", System.getenv("OA_LEAVE_IT_MANAGER_PASSWORD"));
        var start = findUnoccupiedFixtureStart(40000, 3000, 4);
        String id = submitForTest(employee,start,72);
        String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?", String.class, Long.parseLong(id));
        String task = tasks.createTaskQuery().processInstanceId(process).singleResult().getId();
        assertThatThrownBy(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
            try { assertThat(postDecision(manager,task,"APPROVE","reviewed")).isEqualTo(200); }
            catch (Exception e) { throw new IllegalStateException(e); }
            assertThat(tasks.createTaskQuery().processInstanceId(process).taskAssignee("E001").count()).isEqualTo(1);
            throw new IllegalStateException("action-rollback-probe");
        })).hasMessage("action-rollback-probe");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_leave_event WHERE application_id=?", Long.class, id)).isZero();
        assertThat(tasks.createTaskQuery().taskId(task).taskAssignee("E002").count()).isEqualTo(1);
        assertThat(tasks.createTaskQuery().processInstanceId(process).taskAssignee("E001").count()).isZero();
    }

    private OffsetDateTime findUnoccupiedFixtureStart(int baseDays, int rangeDays, int spanDays) {
        for (int attempt = 0; attempt < 100; attempt++) {
            var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(baseDays + java.util.concurrent.ThreadLocalRandom.current().nextInt(rangeDays)).withMinute(0).withSecond(0).withNano(0);
            var end = start.plusDays(spanDays);
            Long count = jdbc.queryForObject("SELECT (SELECT COUNT(*) FROM oa_leave_application WHERE applicant_id=3 AND start_at < ? AND end_at > ?) + (SELECT COUNT(*) FROM oa_business_trip WHERE applicant_id=3 AND start_at < ? AND end_at > ?)", Long.class,
                    end.toLocalDateTime(),start.toLocalDateTime(),end.toLocalDateTime(),start.toLocalDateTime());
            if (count != null && count == 0) return start;
        }
        throw new IllegalStateException("No unoccupied fixture interval found in isolated database");
    }

    private String submitForTest(String token, OffsetDateTime start, int hours) throws Exception {
        var body = java.util.Map.of("leaveType","PERSONAL","startTime",start.toString(),"endTime",start.plusHours(hours).toString(),"reason","action fixture","requestId",UUID.randomUUID().toString());
        var response = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/leave-applications").header("Authorization","Bearer "+token).contentType("application/json").content(json.writeValueAsBytes(body))).andReturn().getResponse();
        assertThat(response.getStatus()).isEqualTo(200);
        return json.readTree(response.getContentAsString()).path("data").path("applicationId").asText();
    }

    private int postDecision(String token, String task, String action, String comment) throws Exception {
        var body = new java.util.HashMap<String,Object>(); body.put("action",action); if(comment != null) body.put("comment",comment);
        return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/approval-tasks/"+task+"/complete").header("Authorization","Bearer "+token).contentType("application/json").content(json.writeValueAsBytes(body))).andReturn().getResponse().getStatus();
    }

    private org.springframework.mock.web.MockHttpServletResponse getDetail(String token, String id) throws Exception {
        return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/v1/leave-applications/"+id).header("Authorization","Bearer "+token)).andReturn().getResponse();
    }
}
