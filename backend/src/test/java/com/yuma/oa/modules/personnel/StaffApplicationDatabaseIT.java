package com.yuma.oa.modules.personnel;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.modules.personnel.application.*;
import com.yuma.oa.modules.personnel.domain.*;
import com.yuma.oa.modules.personnel.infrastructure.StaffApplicationMapper;
import com.yuma.oa.modules.system.infrastructure.AuthSessionMapper;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import static com.yuma.oa.modules.personnel.domain.StaffApplicationType.*;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** 使用真实 Spring Security/控制器/事务/Flowable/MySQL。只在显式启用的隔离库运行。 */
@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE, printOnlyOnFailure = false)
@EnabledIfEnvironmentVariable(named="OA_STAFF_IT", matches="1")
class StaffApplicationDatabaseIT {
    @Autowired StaffApplicationService submissions;
    @Autowired StaffApplicationActionService actions;
    @Autowired StaffApplicationQueries queries;
    @Autowired JdbcTemplate jdbc;
    @Autowired RuntimeService runtime;
    @MockitoSpyBean TaskService tasks;
    @Autowired ObjectMapper json;
    @Autowired MockMvc http;
    @Autowired AuthSessionMapper sessions;
    @Autowired JwtEncoder encoder;
    @MockitoSpyBean StaffApplicationMapper applications;
    private long applicant;
    private String applicantNo;

    @DynamicPropertySource static void properties(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:3306/oa_auth_test");
        p.add("spring.datasource.username", () -> System.getenv("OA_AUTH_IT_USERNAME"));
        p.add("spring.datasource.password", () -> System.getenv("OA_AUTH_IT_PASSWORD"));
        // 库结构必须预先准备，测试不能把连接错的库自动初始化。
        p.add("flowable.database-schema-update", () -> "false");
        byte[] secret = new byte[32]; new java.security.SecureRandom().nextBytes(secret);
        p.add("AUTH_JWT_SECRET", () -> Base64.getEncoder().encodeToString(secret));
        p.add("oa.auth.web-origin", () -> "http://localhost:5173");
    }

    @BeforeEach void fixture() {
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("oa_auth_test");
        String marker = "staff-it-" + UUID.randomUUID();
        // 每个用例建立独立模拟员工，不修改原有 15 人的密码、在职状态或组织关系。
        jdbc.update("INSERT INTO sys_user(login_name,password_hash,enabled) VALUES(?,?,1)", marker,
                new BCryptPasswordEncoder().encode(UUID.randomUUID().toString()));
        long userId = jdbc.queryForObject("SELECT id FROM sys_user WHERE login_name=?", Long.class, marker);
        long department = jdbc.queryForObject("SELECT department_id FROM org_employee WHERE employee_no='E003'", Long.class);
        applicantNo = marker;
        jdbc.update("INSERT INTO org_employee(employee_no,name,department_id,user_id,employment_status) VALUES(?,?,?,?,'ACTIVE')",
                marker, "staff integration fixture", department, userId);
        applicant = jdbc.queryForObject("SELECT id FROM org_employee WHERE employee_no=?", Long.class, marker);
        jdbc.update("INSERT INTO sys_user_role(user_id,role_id) SELECT ?,id FROM sys_role WHERE role_code='EMPLOYEE'", userId);
    }

    @Test void overtimeHttpLifecycleWithRealSecurityAndPermissions() throws Exception {
        var request = overtime(); String base = "/api/v1/staff-applications/overtime";
        String ownerToken = bearer(applicant);
        http.perform(post(base).contentType("application/json").content(json.writeValueAsBytes(request)))
                .andExpect(status().isUnauthorized());
        http.perform(post(base + "/preview").header("Authorization",ownerToken).contentType("application/json").content(json.writeValueAsBytes(request)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.durationHours").value(3))
                .andExpect(jsonPath("$.data.estimatedNodes.length()").value(1));
        String response = http.perform(post(base).header("Authorization",ownerToken).contentType("application/json").content(json.writeValueAsBytes(request)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        long id = Long.parseLong(json.readTree(response).path("data").path("applicationId").asText());
        String task = task(id);
        http.perform(get(base + "/" + id).header("Authorization", ownerToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.allowedActions[0]").value("WITHDRAW"));
        http.perform(get(base + "/todo").header("Authorization",ownerToken)).andExpect(status().isForbidden());
        String managerToken = bearer(employee("E002"));
        http.perform(get(base + "/todo").header("Authorization",managerToken)).andExpect(status().isOk());
        assertThat(queries.todo(OVERTIME,"E002",1,100).records()).anyMatch(row -> row.applicationId().equals(Long.toString(id)));
        assertThat(queries.todo(OVERTIME,"E005",1,100).records()).noneMatch(row -> row.applicationId().equals(Long.toString(id)));
        http.perform(post(base + "/tasks/" + task + "/complete").header("Authorization", bearer(employee("E005")))
                .contentType("application/json").content("{\"action\":\"APPROVE\"}"))
                .andExpect(status().isForbidden());
        assertThat(tasks.createTaskQuery().taskId(task).count()).isEqualTo(1);
        assertThat(eventCount(id)).isZero();
        http.perform(post(base + "/tasks/" + task + "/complete").header("Authorization",managerToken)
                .contentType("application/json").content("{\"action\":\"APPROVE\"}"))
                .andExpect(status().isOk());
        assertThat(detail(OVERTIME,id).application().status()).isEqualTo("APPROVED");
        assertThat(detail(OVERTIME,id).allowedActions()).isEmpty();
        assertThat(queries.done(OVERTIME,employee("E002"),1,100).records()).anyMatch(row -> row.application().applicationId().equals(Long.toString(id)));
        assertThat(submissions.submit(OVERTIME,applicant,request).applicationId()).isEqualTo(Long.toString(id));
        http.perform(get(base).header("Authorization", ownerToken)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.records[0].status").value("APPROVED"));
        http.perform(get(base + "/done").header("Authorization",managerToken)).andExpect(status().isOk());
        http.perform(get(base).param("size","101").header("Authorization",ownerToken)).andExpect(status().isBadRequest());
    }

    @Test void regularizationAndResignationRouteToHrWithoutChangingEmployeeOrAccount() {
        for (var type : List.of(REGULARIZATION, RESIGNATION)) {
            long id = submit(type, personnel(type));
            assertThat(tasks.createTaskQuery().taskId(task(id)).singleResult().getAssignee()).isEqualTo("E002");
            approve(type,id,"E002");
            assertThat(detail(type,id).application().status()).isEqualTo("PENDING");
            assertThat(tasks.createTaskQuery().taskId(task(id)).singleResult().getAssignee()).isEqualTo("E009");
            approve(type,id,"E009");
            assertThat(detail(type,id).application().status()).isEqualTo("APPROVED");
            assertThat(detail(type,id).history()).extracting(StaffApplicationQueries.Event::action).containsExactly("SUBMIT","APPROVE","APPROVE");
            assertCode(() -> submissions.submit(type,applicant,personnel(type)), "STAFF_APPLICATION_EXISTS");
        }
        assertThat(jdbc.queryForObject("SELECT employment_status FROM org_employee WHERE id=?",String.class,applicant)).isEqualTo("ACTIVE");
        assertThat(jdbc.queryForObject("SELECT u.enabled FROM sys_user u JOIN org_employee e ON e.user_id=u.id WHERE e.id=?",Boolean.class,applicant)).isTrue();
    }

    @Test void rejectionRequiresCommentAndFreesApplicationForResubmission() {
        long id = submit(REGULARIZATION, personnel(REGULARIZATION));
        String first = task(id);
        assertCode(() -> actions.complete(REGULARIZATION,first,employee("E002"),"E002","fixture","REJECT"," "),"INVALID_ARGUMENT");
        assertThat(eventCount(id)).isZero();
        actions.complete(REGULARIZATION,first,employee("E002"),"E002","fixture","REJECT","需要补充总结");
        assertThat(detail(REGULARIZATION,id).application().status()).isEqualTo("REJECTED");
        assertThat(submit(REGULARIZATION,personnel(REGULARIZATION))).isNotEqualTo(id);
    }

    @Test void withdrawalDuringSecondStageRemovesTasksAndRetainsHandledVisibility() {
        long id = submit(RESIGNATION, personnel(RESIGNATION));
        approve(RESIGNATION,id,"E002");
        String second = task(id);
        assertCode(() -> actions.withdraw(RESIGNATION,id,employee("E005"),"fixture"),"FORBIDDEN");
        assertThat(tasks.createTaskQuery().taskId(second).count()).isEqualTo(1);
        actions.withdraw(RESIGNATION,id,applicant,"fixture");
        assertThat(detail(RESIGNATION,id).application().status()).isEqualTo("WITHDRAWN");
        assertThat(tasks.createTaskQuery().taskId(second).count()).isZero();
        assertThat(queries.detail(RESIGNATION,id,employee("E002"),"E002",false,true,false).history()).hasSize(3);
        assertCode(() -> actions.complete(RESIGNATION,second,employee("E009"),"E009","fixture","APPROVE",null),"TASK_ALREADY_PROCESSED");
        assertThat(submit(RESIGNATION,personnel(RESIGNATION))).isNotEqualTo(id);
    }

    @Test void unrelatedEmployeesAndWrongBusinessTypeCannotReadOrHandle() {
        long id = submit(OVERTIME,overtime()); String first = task(id);
        assertCode(() -> queries.detail(OVERTIME,id,employee("E005"),"E005",false,true,true),"FORBIDDEN");
        assertCode(() -> queries.detail(RESIGNATION,id,applicant,applicantNo,false,false,true),"NOT_FOUND");
        assertCode(() -> actions.complete(RESIGNATION,first,employee("E002"),"E002","fixture","APPROVE",null),"FORBIDDEN");
        assertThat(eventCount(id)).isZero();
        assertThat(tasks.createTaskQuery().taskId(first).count()).isEqualTo(1);
    }

    @Test void overtimeUsesHalfOpenPeriodsAndRejectedOrWithdrawnTimesAreFree() {
        var original = overtime(); long id = submit(OVERTIME,original);
        var overlap = new StaffApplicationRequest(original.overtimeType(),original.startTime().plusHours(1),original.endTime().plusHours(1),null,"fixture",null,null,UUID.randomUUID().toString());
        assertCode(() -> submit(OVERTIME,overlap),"OVERTIME_TIME_OVERLAP");
        var adjacent = new StaffApplicationRequest(original.overtimeType(),original.endTime(),original.endTime().plusHours(1),null,"fixture",null,null,UUID.randomUUID().toString());
        assertThat(submit(OVERTIME,adjacent)).isPositive();
        actions.withdraw(OVERTIME,id,applicant,"fixture");
        assertThat(submit(OVERTIME,new StaffApplicationRequest(original.overtimeType(),original.startTime(),original.endTime(),null,"fixture",null,null,UUID.randomUUID().toString()))).isPositive();
    }

    @Test void concurrentSameRequestProducesOneApplicationAndChangedContentConflicts() throws Exception {
        var request = personnel(REGULARIZATION);
        var results = race(() -> submissions.submit(REGULARIZATION,applicant,request).applicationId(),
                () -> submissions.submit(REGULARIZATION,applicant,request).applicationId());
        assertThat(results.get(0)).isEqualTo(results.get(1));
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_staff_application WHERE applicant_id=? AND request_id=?",Long.class,applicant,request.requestId())).isEqualTo(1);
        var changed = new StaffApplicationRequest(null,null,null,request.effectiveDate(),null,"changed",null,request.requestId());
        assertCode(() -> submissions.submit(REGULARIZATION,applicant,changed),"IDEMPOTENCY_KEY_REUSED");
    }

    @Test void concurrentDifferentRequestsCannotOverlapOrDuplicatePersonnelApplication() throws Exception {
        for (var type : List.of(OVERTIME,RESIGNATION)) {
            var first = type == OVERTIME ? overtime() : personnel(type);
            var second = new StaffApplicationRequest(first.overtimeType(),first.startTime(),first.endTime(),first.effectiveDate(),first.reason(),first.workSummary(),first.handoverPlan(),UUID.randomUUID().toString());
            var results = race(() -> result(() -> submit(type,first)), () -> result(() -> submit(type,second)));
            assertThat(results).containsExactlyInAnyOrder("ok",type == OVERTIME ? "OVERTIME_TIME_OVERLAP" : "STAFF_APPLICATION_EXISTS");
        }
    }

    @Test void concurrentCompletionCanSucceedOnlyOnce() throws Exception {
        long id = submit(OVERTIME,overtime()); String first = task(id);
        var results = race(() -> result(() -> complete(OVERTIME,first,"E002")), () -> result(() -> complete(OVERTIME,first,"E002")));
        assertThat(results).containsExactlyInAnyOrder("ok","TASK_ALREADY_PROCESSED");
        assertThat(eventCount(id)).isEqualTo(1);
        assertThat(detail(OVERTIME,id).application().status()).isEqualTo("APPROVED");
    }

    @Test void finalApprovalAndWithdrawalHaveOnlyOneWinner() throws Exception {
        long id = submit(RESIGNATION,personnel(RESIGNATION)); approve(RESIGNATION,id,"E002"); String second = task(id);
        var results = race(() -> result(() -> complete(RESIGNATION,second,"E009")),
                () -> result(() -> actions.withdraw(RESIGNATION,id,applicant,"fixture")));
        assertThat(results.stream().filter("ok"::equals).count()).isEqualTo(1);
        assertThat(eventCount(id)).isEqualTo(2);
        assertThat(detail(RESIGNATION,id).application().status()).isIn("APPROVED","WITHDRAWN");
    }

    @Test void failureAfterProcessCreationRollsBackApplicationAndEngine() {
        var request = overtime(); var process = new AtomicReference<String>();
        doAnswer(call -> { process.set(call.getArgument(1)); return 0; }).when(applications).link(anyLong(),anyString());
        try { assertThatThrownBy(() -> submit(OVERTIME,request)).isInstanceOf(IllegalStateException.class); }
        finally { reset(applications); }
        assertThat(process.get()).isNotBlank();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM oa_staff_application WHERE request_id=?",Long.class,request.requestId())).isZero();
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(process.get()).count()).isZero();
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM ACT_HI_PROCINST WHERE PROC_INST_ID_=?",Long.class,process.get())).isZero();
    }

    @Test void failureDuringCompletionRollsBackEventAndOutcomeAndKeepsTask() {
        long id = submit(OVERTIME,overtime()); String first = task(id);
        // 此位置在事件 INSERT 与结果变量写入之后，验证办理失败不会留下伪成功记录。
        doThrow(new IllegalStateException("injected completion failure")).when(tasks).complete(first);
        try { assertThatThrownBy(() -> complete(OVERTIME,first,"E002")).isInstanceOf(IllegalStateException.class); }
        finally { reset(tasks); }
        assertThat(eventCount(id)).isZero();
        assertThat(tasks.createTaskQuery().taskId(first).singleResult().getAssignee()).isEqualTo("E002");
        String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_staff_application WHERE id=?",String.class,id);
        assertThat(runtime.getVariable(process,"leaveOutcome")).isNull();
        assertThat(detail(OVERTIME,id).application().status()).isEqualTo("PENDING");
        approve(OVERTIME,id,"E002");
        assertThat(eventCount(id)).isEqualTo(1);
    }

    @Test void httpFieldErrorsAndDisabledAccountAreEnforced() throws Exception {
        String token = bearer(applicant);
        String base = "/api/v1/staff-applications/resignation";
        var invalid = new StaffApplicationRequest(null,null,null,LocalDate.now(ZoneOffset.ofHours(8)).plusDays(7)," ",null,null,UUID.randomUUID().toString());
        http.perform(post(base).header("Authorization",token).contentType("application/json").content(json.writeValueAsBytes(invalid)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.data.fieldErrors.reason").exists());
        jdbc.update("UPDATE sys_user u JOIN org_employee e ON e.user_id=u.id SET u.enabled=0 WHERE e.id=?",applicant);
        http.perform(get(base).header("Authorization",token)).andExpect(status().isUnauthorized());
        assertCode(() -> submit(RESIGNATION,personnel(RESIGNATION)),"FORBIDDEN");
    }

    private StaffApplicationRequest overtime() {
        var start = OffsetDateTime.now(ZoneOffset.ofHours(8)).plusDays(7).withMinute(0).withSecond(0).withNano(0);
        return new StaffApplicationRequest("WORKDAY",start,start.plusHours(3),null,"staff integration fixture",null,null,UUID.randomUUID().toString());
    }
    private StaffApplicationRequest personnel(StaffApplicationType type) {
        return new StaffApplicationRequest(null,null,null,LocalDate.now(ZoneOffset.ofHours(8)).plusDays(30),
                type == RESIGNATION ? "staff integration fixture" : null,type == REGULARIZATION ? "staff integration fixture" : null,null,UUID.randomUUID().toString());
    }
    private long submit(StaffApplicationType type, StaffApplicationRequest request) { return Long.parseLong(submissions.submit(type,applicant,request).applicationId()); }
    private long employee(String no) { return jdbc.queryForObject("SELECT id FROM org_employee WHERE employee_no=?",Long.class,no); }
    private String task(long id) {
        String process = jdbc.queryForObject("SELECT process_instance_id FROM oa_staff_application WHERE id=?",String.class,id);
        return tasks.createTaskQuery().processInstanceId(process).singleResult().getId();
    }
    private long eventCount(long id) { return jdbc.queryForObject("SELECT COUNT(*) FROM oa_staff_application_event WHERE application_id=?",Long.class,id); }
    private StaffApplicationQueries.Detail detail(StaffApplicationType type,long id) { return queries.detail(type,id,applicant,applicantNo,false,false,true); }
    private void approve(StaffApplicationType type,long id,String no) { complete(type,task(id),no); }
    private void complete(StaffApplicationType type,String task,String no) { actions.complete(type,task,employee(no),no,"fixture","APPROVE",null); }
    private void assertCode(Runnable call,String code) { assertThatThrownBy(call::run).isInstanceOfSatisfying(BusinessException.class,e -> assertThat(e.code()).isEqualTo(code)); }
    private String result(Runnable call) { try { call.run(); return "ok"; } catch (BusinessException e) { return e.code(); } }
    private List<String> race(Callable<String> first, Callable<String> second) throws Exception {
        var gate = new CountDownLatch(1); var pool = Executors.newFixedThreadPool(2);
        try {
            var a = pool.submit(() -> { gate.await(); return first.call(); });
            var b = pool.submit(() -> { gate.await(); return second.call(); });
            gate.countDown(); return List.of(a.get(30,TimeUnit.SECONDS),b.get(30,TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
    }
    private String bearer(long employeeId) {
        long user = jdbc.queryForObject("SELECT user_id FROM org_employee WHERE id=?",Long.class,employeeId);
        String sid = UUID.randomUUID().toString();
        byte[] hash = new byte[32]; new java.security.SecureRandom().nextBytes(hash);
        sessions.create(sid,user,hash,LocalDateTime.now(ZoneOffset.UTC).plusMinutes(20));
        var claims = JwtClaimsSet.builder().issuer("oa-system").subject(Long.toString(user)).issuedAt(Instant.now())
                .expiresAt(Instant.now().plusSeconds(900)).claim("sid",sid).build();
        return "Bearer " + encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(),claims)).getTokenValue();
    }
}
