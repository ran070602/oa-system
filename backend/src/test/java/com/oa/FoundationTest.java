package com.oa;

import com.oa.common.api.PageQuery;
import com.oa.modules.organization.application.EmployeeDirectory;
import com.oa.modules.system.infrastructure.LoginAccountMapper;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.mock.web.MockHttpSession;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FoundationTest {
    @MockitoBean LoginAccountMapper accounts;
    @MockitoBean EmployeeDirectory employees;
    @Autowired MockMvc mvc;
    @Autowired Validator validator;

    @Test
    void credentialsEstablishIdentityAndPermissionIsCheckedOnEveryRequest() throws Exception {
        String password = java.util.UUID.randomUUID().toString();
        var engineer = new EmployeeDirectory.Employee(3, "E003", "员工", "TECH", "技术部");
        when(accounts.credentials("demo.engineer")).thenReturn(
                new LoginAccountMapper.Credentials(3, new BCryptPasswordEncoder().encode(password)));
        when(accounts.enabled(3)).thenReturn(true);
        when(employees.findActive(3)).thenReturn(engineer);
        mvc.perform(get("/api/v1/employees/me")).andExpect(status().isUnauthorized());
        var prior = new MockHttpSession();
        var login = mvc.perform(post("/api/v1/auth/login").session(prior).contentType("application/json")
                        .content("{\"loginName\":\"demo.engineer\",\"password\":\"" + password + "\"}"))
                .andExpect(status().isOk()).andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);
        assertThat(prior.isInvalid()).isTrue();
        mvc.perform(get("/api/v1/employees/me").param("employeeNo", "E001").session(session))
                .andExpect(jsonPath("$.data.employeeNo").value("E003"));
        mvc.perform(get("/api/v1/auth/approval-access").session(session)).andExpect(status().isForbidden());
        when(accounts.permitted(3, "leave.decide")).thenReturn(true);
        mvc.perform(get("/api/v1/auth/approval-access").session(session)).andExpect(status().isOk());
        when(accounts.enabled(3)).thenReturn(false);
        mvc.perform(get("/api/v1/employees/me").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void enforcesPageLimits() {
        assertThat(validator.validate(new PageQuery(0, 101))).hasSize(2);
        assertThat(validator.validate(new PageQuery(1, 100))).isEmpty();
    }

    @Test
    void returnsTraceInEnvelopeAndHeader() throws Exception {
        var response = mvc.perform(get("/api/v1/info"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.code").value("OK"))
                .andReturn().getResponse();
        var trace = response.getHeader("X-Trace-Id");
        assertThat(trace).isNotBlank();
        assertThat(response.getContentAsString()).contains(trace);
    }

    @Test
    void missingRouteHasStandardError() throws Exception {
        mvc.perform(get("/api/v1/missing")).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void exposesApiContract() throws Exception {
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/v1/info'].get").exists());
    }
}
