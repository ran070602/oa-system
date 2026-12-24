package com.yuma.oa;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("auth-only")
@SpringBootTest
@AutoConfigureMockMvc(print = MockMvcPrint.NONE)
@EnabledIfEnvironmentVariable(named = "OA_PERSONAL_CENTER_IT", matches = "1")
class PersonalCenterDatabaseIT {
    private static final String ORIGIN = "http://localhost:5173";
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @DynamicPropertySource
    static void config(DynamicPropertyRegistry properties) {
        byte[] key = new byte[32];
        new SecureRandom().nextBytes(key);
        properties.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:33358/oa_personal_center_test");
        properties.add("spring.datasource.username", () -> System.getenv("OA_PERSONAL_CENTER_IT_USERNAME"));
        properties.add("spring.datasource.password", () -> System.getenv("OA_PERSONAL_CENTER_IT_PASSWORD"));
        properties.add("AUTH_JWT_SECRET", () -> Base64.getEncoder().encodeToString(key));
        properties.add("oa.auth.web-origin", () -> ORIGIN);
    }

    @Test void readsOwnProfileAndRevokesBothDevicesAfterPasswordChange() throws Exception {
        var fixture = createEmployee();
        var first = login(fixture.loginName(), fixture.password());
        var second = login(fixture.loginName(), fixture.password());
        mvc.perform(get("/api/v1/auth/profile").header("Authorization", first.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.employeeNo").value(fixture.employeeNo()))
                .andExpect(jsonPath("$.data.directManagerEmployeeNo").value(fixture.managerNo()))
                .andExpect(jsonPath("$.data.hireDate").value("2025-01-02"));

        String replacement = UUID.randomUUID().toString();
        change(first, fixture.password(), replacement, UUID.randomUUID().toString(), 400);
        change(first, UUID.randomUUID().toString(), replacement, replacement, 403);
        mvc.perform(get("/api/v1/auth/profile").header("Authorization", second.bearer())).andExpect(status().isOk());
        assertThat(change(first, fixture.password(), replacement, replacement, 200).getMaxAge()).isZero();
        for (var device : java.util.List.of(first, second)) {
            mvc.perform(get("/api/v1/auth/profile").header("Authorization", device.bearer())).andExpect(status().isUnauthorized());
            mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN).header("X-OA-CSRF", "1").cookie(device.cookie()))
                    .andExpect(status().isUnauthorized());
        }
        loginRequest(fixture.loginName(), fixture.password()).andExpect(status().isUnauthorized());
        login(fixture.loginName(), replacement);
    }

    @Test void sessionWriteFailureRollsBackPasswordChange() throws Exception {
        var fixture = createEmployee();
        var device = login(fixture.loginName(), fixture.password());
        jdbc.execute("""
                CREATE TRIGGER profile_test_revoke_%1$d BEFORE UPDATE ON sys_auth_session FOR EACH ROW
                BEGIN
                  IF NEW.user_id = %1$d AND NEW.revoked_at IS NOT NULL THEN
                    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Injected session update failure';
                  END IF;
                END
                """.formatted(fixture.userId()));
        String replacement = UUID.randomUUID().toString();
        change(device, fixture.password(), replacement, replacement, 500);
        mvc.perform(get("/api/v1/auth/profile").header("Authorization", device.bearer())).andExpect(status().isOk());
        loginRequest(fixture.loginName(), replacement).andExpect(status().isUnauthorized());
        login(fixture.loginName(), fixture.password());
    }

    private record Fixture(long userId, String loginName, String password, String employeeNo, String managerNo) {}
    private record Device(String bearer, Cookie cookie) {}

    private Fixture createEmployee() {
        String suffix = UUID.randomUUID().toString();
        String loginName = "profile-" + suffix;
        String password = UUID.randomUUID().toString();
        jdbc.update("INSERT INTO sys_user (login_name, password_hash) VALUES (?, ?)",
                loginName, new BCryptPasswordEncoder().encode(password));
        long userId = jdbc.queryForObject("SELECT id FROM sys_user WHERE login_name = ?", Long.class, loginName);
        jdbc.update("INSERT INTO org_department (dept_code, name) VALUES (?, 'Test department')", suffix);
        long department = jdbc.queryForObject("SELECT id FROM org_department WHERE dept_code = ?", Long.class, suffix);
        String managerNo = "manager-" + suffix;
        jdbc.update("INSERT INTO org_employee (employee_no, name, department_id, employment_status) VALUES (?, 'Test manager', ?, 'ACTIVE')",
                managerNo, department);
        long manager = jdbc.queryForObject("SELECT id FROM org_employee WHERE employee_no = ?", Long.class, managerNo);
        String employeeNo = "employee-" + suffix;
        jdbc.update("""
                INSERT INTO org_employee (employee_no, name, department_id, user_id, employment_status, direct_manager_id, hire_date)
                VALUES (?, 'Test employee', ?, ?, 'ACTIVE', ?, '2025-01-02')
                """, employeeNo, department, userId, manager);
        return new Fixture(userId, loginName, password, employeeNo, managerNo);
    }

    private org.springframework.test.web.servlet.ResultActions loginRequest(String loginName, String password) throws Exception {
        return mvc.perform(post("/api/v1/auth/login").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                .contentType("application/json").content(json.writeValueAsBytes(Map.of("loginName", loginName, "password", password))));
    }

    private Device login(String loginName, String password) throws Exception {
        var response = loginRequest(loginName, password).andExpect(status().isOk()).andReturn().getResponse();
        String access = json.readTree(response.getContentAsString()).path("data").path("accessToken").asText();
        return new Device("Bearer " + access, response.getCookie("oa_refresh"));
    }

    private Cookie change(Device device, String current, String replacement, String confirmation, int expectedStatus) throws Exception {
        return mvc.perform(post("/api/v1/auth/password").header("Authorization", device.bearer())
                .contentType("application/json").content(json.writeValueAsBytes(Map.of(
                        "currentPassword", current, "newPassword", replacement, "confirmPassword", confirmation))))
                .andExpect(status().is(expectedStatus)).andReturn().getResponse().getCookie("oa_refresh");
    }
}
