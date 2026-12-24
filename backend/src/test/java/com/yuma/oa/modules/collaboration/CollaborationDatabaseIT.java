package com.yuma.oa.modules.collaboration;

import java.time.LocalDate;
import java.util.UUID;
import com.fasterxml.jackson.databind.ObjectMapper;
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
import org.springframework.web.server.ResponseStatusException;
import org.springframework.test.web.servlet.MockMvc;
import static org.assertj.core.api.Assertions.*;
import static com.yuma.oa.modules.collaboration.CollaborationService.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@ActiveProfiles("auth-only")
@EnabledIfEnvironmentVariable(named = "OA_COLLAB_IT", matches = "1")
class CollaborationDatabaseIT {
    @Autowired CollaborationService service;
    @Autowired ScheduleService schedules;
    @Autowired TodoService todos;
    @Autowired JdbcTemplate jdbc;
    @Autowired javax.sql.DataSource dataSource;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:33360/oa_collaboration_test");
        registry.add("spring.datasource.username", () -> System.getenv("OA_COLLAB_IT_USERNAME"));
        registry.add("spring.datasource.password", () -> System.getenv("OA_COLLAB_IT_PASSWORD"));
        registry.add("AUTH_JWT_SECRET", () -> java.util.Base64.getEncoder().encodeToString(new byte[32]));
        registry.add("oa.auth.web-origin", () -> "http://localhost:5173");
    }

    @Test void reportIsUniqueAndPrivateUntilSubmitted() {
        long manager = employee(null);
        long author = employee(manager);
        long outsider = employee(null);
        var date = LocalDate.of(2025, 1, 3);
        var draft = service.createReport(author, date, "", null, null);
        long id = Long.parseLong(draft.id());
        rejected(404, () -> service.report(manager, id));
        rejected(400, () -> service.submitReport(author, id, 0));
        rejected(409, () -> service.createReport(author, date, "duplicate", null, null));
        var saved = service.editReport(author, id, 0, "Completed tests", null, null);
        rejected(409, () -> service.submitReport(author, id, 0));
        service.submitReport(author, id, saved.revision());
        assertThat(service.reports(manager, ReportScope.TEAM, 1, 10).records()).extracting(CollaborationMapper.Report::id)
                .containsExactly(draft.id());
        rejected(404, () -> service.report(outsider, id));
        rejected(409, () -> service.editReport(author, id, 2, "late edit", null, null));
    }

    @Test void assignmentAndCompletionRespectEmployeeScope() {
        long manager = employee(null);
        long assignee = employee(manager);
        long outsider = employee(null);
        rejected(403, () -> service.createTask(outsider, assignee, "Not allowed", null, null));
        var task = service.createTask(manager, assignee, "Run checks", null, null);
        long id = Long.parseLong(task.id());
        assertThat(service.tasks(assignee, TaskScope.ASSIGNED, 1, 10).records()).extracting(CollaborationMapper.Task::id)
                .containsExactly(task.id());
        rejected(404, () -> service.task(outsider, id));
        rejected(403, () -> service.changeTask(manager, id, TaskStatus.COMPLETED));
        assertThat(service.changeTask(assignee, id, TaskStatus.COMPLETED).status()).isEqualTo("COMPLETED");
        rejected(409, () -> service.changeTask(manager, id, TaskStatus.CANCELLED));
        assertThat(jdbc.queryForList("SELECT status FROM oa_work_task_event WHERE task_id=? ORDER BY id", String.class, id))
                .containsExactly("OPEN", "COMPLETED");
    }

    @Test void personalCalendarUsesOverlapOwnershipAndRevision() {
        long owner = employee(null);
        long outsider = employee(null);
        var from = LocalDate.of(2026, 11, 20);
        var to = from.plusDays(1);
        var start = java.time.OffsetDateTime.parse("2026-11-19T23:00:00+08:00");
        var end = start.plusHours(2);
        var item = schedules.create(owner, "Spanning event", null, start, end);
        long id = Long.parseLong(item.id());
        assertThat(schedules.list(owner, from, to, 1, 20).records()).containsExactly(item);
        assertThat(schedules.list(owner, to, to.plusDays(1), 1, 20).total()).isZero();
        rejected(404, () -> schedules.cancel(outsider, id, 0));
        rejected(400, () -> schedules.edit(owner, id, 0, "Invalid", null, end, end));
        schedules.edit(owner, id, 0, "Updated", null, start, end);
        rejected(409, () -> schedules.cancel(owner, id, 0));
        schedules.cancel(owner, id, 1);
        assertThat(schedules.list(owner, from, to, 1, 20).total()).isZero();
        assertThat(schedules.find(owner, id).cancelledAt()).isNotNull();
    }

    @Test void openWorkTasksAppearInBothReadModelsUntilCompleted() {
        long owner = employee(null);
        long outsider = employee(null);
        var dueDate = LocalDate.of(2026, 11, 20);
        var task = service.createTask(owner, owner, "Work item", null, dueDate);
        assertThat(todos.list(owner, "unused", false, TodoService.Scope.ALL, 1, 20).records())
                .extracting(TodoMapper.Todo::taskId).containsExactly(task.id());
        assertThat(todos.list(outsider, "unused", false, TodoService.Scope.WORK, 1, 20).total()).isZero();
        assertThat(todos.list(owner, "unused", false, TodoService.Scope.APPROVAL, 1, 20).total()).isZero();
        assertThat(schedules.deadlines(owner, dueDate, dueDate.plusDays(1), 1, 20).records())
                .extracting(ScheduleMapper.Deadline::taskId).containsExactly(task.id());
        assertThat(schedules.list(owner, dueDate, dueDate.plusDays(1), 1, 20).total()).isZero();
        service.changeTask(owner, Long.parseLong(task.id()), TaskStatus.COMPLETED);
        assertThat(todos.list(owner, "unused", false, TodoService.Scope.ALL, 1, 20).total()).isZero();
        assertThat(schedules.deadlines(owner, dueDate, dueDate.plusDays(1), 1, 20).total()).isZero();
    }

    @Test void signedInEmployeesUseOnlyTheirOwnCalendarAndTodoOverHttp() throws Exception {
        long owner = employee(null);
        long outsider = employee(null);
        var ownerToken = bearer(owner);
        var outsiderToken = bearer(outsider);
        mvc.perform(get("/api/v1/my-todos")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/schedules").param("from", "2026-11-20").param("to", "2026-11-21"))
                .andExpect(status().isUnauthorized());
        var created = mvc.perform(post("/api/v1/schedules").header("Authorization", ownerToken)
                .contentType("application/json").content("""
                        {"title":"Calendar test","startAt":"2026-11-19T16:30:00Z","endAt":"2026-11-19T17:30:00Z"}
                        """)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.startAt").value("2026-11-20T00:30:00+08:00"))
                .andExpect(jsonPath("$.data.revision").value(0)).andReturn();
        String id = json.readTree(created.getResponse().getContentAsByteArray()).path("data").path("id").asText();
        mvc.perform(get("/api/v1/schedules/{id}", id).header("Authorization", outsiderToken))
                .andExpect(status().isNotFound());
        mvc.perform(post("/api/v1/schedules/{id}/cancel", id).header("Authorization", outsiderToken)
                .contentType("application/json").content("{\"revision\":0}")).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/schedules").header("Authorization", ownerToken)
                .param("from", "2026-11-20").param("to", "2026-11-21"))
                .andExpect(jsonPath("$.data.total").value(1));
        mvc.perform(post("/api/v1/schedules/{id}/cancel", id).header("Authorization", ownerToken)
                .contentType("application/json").content("{\"revision\":0}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.revision").value(1));
        mvc.perform(post("/api/v1/schedules/{id}/cancel", id).header("Authorization", ownerToken)
                .contentType("application/json").content("{\"revision\":0}")).andExpect(status().isConflict());

        var task = service.createTask(owner, owner, "HTTP test task", null, LocalDate.of(2026, 11, 20));
        mvc.perform(get("/api/v1/my-todos").header("Authorization", outsiderToken).param("employeeId", Long.toString(owner)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        mvc.perform(get("/api/v1/my-todos").header("Authorization", ownerToken).param("scope", "WORK"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.records[0].taskId").value(task.id()));
        mvc.perform(get("/api/v1/schedules/task-deadlines").header("Authorization", ownerToken)
                .param("from", "2026-11-20").param("to", "2026-11-21"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.records[0].taskId").value(task.id()));
        mvc.perform(post("/api/v1/work-tasks/{id}/status", task.id()).header("Authorization", ownerToken)
                .contentType("application/json").content("{\"status\":\"COMPLETED\"}")).andExpect(status().isOk());
        mvc.perform(get("/api/v1/my-todos").header("Authorization", ownerToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
    }

    @Test void notificationsFollowTaskEventsAndArePrivateToTheRecipient() throws Exception {
        long manager = employee(null);
        long assignee = employee(manager);
        String managerToken = bearer(manager);
        String assigneeToken = bearer(assignee);
        mvc.perform(get("/api/v1/notifications")).andExpect(status().isUnauthorized());
        var task = service.createTask(manager, assignee, "Review test report", null, null);
        assertUnread(assigneeToken, 1);
        assertUnread(managerToken, 0);
        var response = mvc.perform(get("/api/v1/notifications").param("unreadOnly", "true")
                .header("Authorization", assigneeToken)).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.records[0].body").value(task.title())).andReturn().getResponse();
        String id = json.readTree(response.getContentAsByteArray()).at("/data/records/0/id").asText();
        mvc.perform(post("/api/v1/notifications/{id}/read", id).header("Authorization", managerToken))
                .andExpect(status().isNotFound());
        assertUnread(assigneeToken, 1);
        for (int attempt = 0; attempt < 2; attempt++) {
            mvc.perform(post("/api/v1/notifications/{id}/read", id).header("Authorization", assigneeToken))
                    .andExpect(status().isOk());
        }
        assertUnread(assigneeToken, 0);
        service.changeTask(assignee, Long.parseLong(task.id()), TaskStatus.COMPLETED);
        assertUnread(managerToken, 1);
        mvc.perform(post("/api/v1/notifications/read-all").header("Authorization", assigneeToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.updatedCount").value(0));
        assertUnread(managerToken, 1);
        mvc.perform(post("/api/v1/notifications/read-all").header("Authorization", managerToken))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.updatedCount").value(1));
        assertUnread(managerToken, 0);
    }

    @Test void globalSearchFiltersPrivateRecordsAndTreatsPercentLiterally() throws Exception {
        long owner = employee(null);
        long outsider = employee(null);
        var ownerToken = bearer(owner);
        var outsiderToken = bearer(outsider);
        String key = UUID.randomUUID().toString();
        String title = key + "%";
        var start = java.time.OffsetDateTime.parse("2026-11-20T09:00:00+08:00");
        var schedule = schedules.create(owner, title, null, start, start.plusHours(1));
        service.createTask(owner, owner, key + "other", null, null);
        var task = service.createTask(owner, owner, title, null, null);
        mvc.perform(get("/api/v1/search").param("q", title)).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/search").header("Authorization", ownerToken).param("q", " "))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/search").header("Authorization", outsiderToken).param("q", title))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
        mvc.perform(get("/api/v1/search").header("Authorization", ownerToken).param("q", title).param("size", "1"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(2))
                .andExpect(jsonPath("$.data.records[0].id").value(schedule.id()));
        mvc.perform(get("/api/v1/search").header("Authorization", ownerToken).param("q", title).param("type", "WORK_TASK"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(1))
                .andExpect(jsonPath("$.data.records[0].id").value(task.id()));
        schedules.cancel(owner, Long.parseLong(schedule.id()), schedule.revision());
        mvc.perform(get("/api/v1/search").header("Authorization", ownerToken).param("q", title).param("type", "SCHEDULE"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.total").value(0));
    }

    private void assertUnread(String token, int count) throws Exception {
        mvc.perform(get("/api/v1/notifications/unread-count").header("Authorization", token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.unreadCount").value(count));
    }

    private String bearer(long employeeId) throws Exception {
        String loginName = jdbc.queryForObject("""
                SELECT u.login_name FROM sys_user u JOIN org_employee e ON e.user_id=u.id WHERE e.id=?
                """, String.class, employeeId);
        String password = UUID.randomUUID().toString();
        jdbc.update("""
                UPDATE sys_user SET password_hash=? WHERE login_name=?
                """, new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode(password), loginName);
        var result = mvc.perform(post("/api/v1/auth/login").header("Origin", "http://localhost:5173")
                .header("X-OA-CSRF", "1").contentType("application/json").content(json.writeValueAsBytes(
                        java.util.Map.of("loginName", loginName, "password", password))))
                .andExpect(status().isOk()).andReturn();
        String token = json.readTree(result.getResponse().getContentAsByteArray()).path("data").path("accessToken").asText();
        assertThat(token).isNotBlank();
        return "Bearer " + token;
    }

    @Test void approvalIsVisibleOnlyToCurrentAssigneeAndDisappearsAfterCompletion() {
        long author = employee(null);
        long assignee = employee(null);
        String assigneeNo = jdbc.queryForObject("SELECT employee_no FROM org_employee WHERE id=?", String.class, assignee);
        String authorNo = jdbc.queryForObject("SELECT employee_no FROM org_employee WHERE id=?", String.class, author);
        var configuration = org.flowable.engine.ProcessEngineConfiguration.createStandaloneProcessEngineConfiguration();
        configuration.setDataSource(dataSource);
        configuration.setDatabaseSchemaUpdate("true");
        configuration.setAsyncExecutorActivate(false);
        var engine = configuration.buildProcessEngine();
        try {
            var deployment = engine.getRepositoryService().createDeployment().addString("todo-test.bpmn20.xml", """
                    <definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
                      xmlns:flowable="http://flowable.org/bpmn" targetNamespace="oa-test">
                      <process id="workTodoTest" isExecutable="true">
                        <startEvent id="start"/><sequenceFlow id="first" sourceRef="start" targetRef="review"/>
                        <userTask id="review" flowable:assignee="${reviewer}"/>
                        <sequenceFlow id="last" sourceRef="review" targetRef="end"/><endEvent id="end"/>
                      </process>
                    </definitions>
                    """).deploy();
            var instance = engine.getRuntimeService().startProcessInstanceByKey("workTodoTest", java.util.Map.of("reviewer", assigneeNo));
            jdbc.update("""
                    INSERT INTO oa_leave_application (applicant_id,start_at,end_at,reason,process_instance_id)
                    VALUES (?, '2028-01-01 09:00:00', '2028-01-01 10:00:00', 'Test', ?)
                    """, author, instance.getId());
            var task = engine.getTaskService().createTaskQuery().processInstanceId(instance.getId()).singleResult();
            assertThat(todos.list(assignee, assigneeNo, true, TodoService.Scope.ALL, 1, 20).records())
                    .extracting(TodoMapper.Todo::taskId).containsExactly(task.getId());
            assertThat(todos.list(assignee, assigneeNo, false, TodoService.Scope.ALL, 1, 20).total()).isZero();
            assertThat(todos.list(author, authorNo, true, TodoService.Scope.APPROVAL, 1, 20).total()).isZero();
            assertThat(engine.getTaskService().createTaskQuery().taskId(task.getId()).count()).isEqualTo(1);
            engine.getTaskService().complete(task.getId());
            assertThat(todos.list(assignee, assigneeNo, true, TodoService.Scope.APPROVAL, 1, 20).total()).isZero();
            engine.getRepositoryService().deleteDeployment(deployment.getId());
        } finally {
            engine.close();
        }
    }

    private long employee(Long manager) {
        String key = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO sys_user (login_name,password_hash) VALUES (?, 'not-a-login-hash')", key);
        long user = jdbc.queryForObject("SELECT id FROM sys_user WHERE login_name=?", Long.class, key);
        jdbc.update("INSERT INTO org_department (dept_code,name) VALUES (?, 'Test department')", key);
        long department = jdbc.queryForObject("SELECT id FROM org_department WHERE dept_code=?", Long.class, key);
        jdbc.update("""
                INSERT INTO org_employee (employee_no,name,department_id,user_id,employment_status,direct_manager_id)
                VALUES (?, 'Test employee', ?, ?, 'ACTIVE', ?)
                """, key, department, user, manager);
        return jdbc.queryForObject("SELECT id FROM org_employee WHERE employee_no=?", Long.class, key);
    }

    private void rejected(int status, Runnable operation) {
        assertThatThrownBy(operation::run).isInstanceOfSatisfying(ResponseStatusException.class,
                failure -> assertThat(failure.getStatusCode().value()).isEqualTo(status));
    }
}
