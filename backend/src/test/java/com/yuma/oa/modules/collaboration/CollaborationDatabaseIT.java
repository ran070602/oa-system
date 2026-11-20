package com.yuma.oa.modules.collaboration;

import java.time.LocalDate;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;
import static org.assertj.core.api.Assertions.*;
import static com.yuma.oa.modules.collaboration.CollaborationService.*;

@SpringBootTest
@ActiveProfiles("auth-only")
@EnabledIfEnvironmentVariable(named = "OA_COLLAB_IT", matches = "1")
class CollaborationDatabaseIT {
    @Autowired CollaborationService service;
    @Autowired JdbcTemplate jdbc;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:33359/oa_collaboration_test");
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
