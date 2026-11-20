package com.yuma.oa;

import com.yuma.oa.modules.organization.application.EmployeeDirectory;
import com.yuma.oa.modules.organization.infrastructure.OrganizationMapper;
import com.yuma.oa.modules.system.infrastructure.AuthSessionMapper;
import com.yuma.oa.modules.system.infrastructure.LoginAccountMapper;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles({"test", "local"})
class LocalDocumentationTest {
    @MockitoBean LoginAccountMapper accounts;
    @MockitoBean EmployeeDirectory employees;
    @MockitoBean OrganizationMapper organization;
    @MockitoBean com.yuma.oa.modules.organization.infrastructure.ContactDirectoryMapper contacts;
    @MockitoBean AuthSessionMapper sessions;
    @MockitoBean org.springframework.jdbc.core.JdbcTemplate jdbc;
    @MockitoBean org.springframework.transaction.PlatformTransactionManager transactions;
    @MockitoBean EmployeeLoginService loginService;
    @Autowired MockMvc mvc;

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry properties) {
        properties.add("AUTH_JWT_SECRET", () -> java.util.Base64.getEncoder().encodeToString(new byte[32]));
        properties.add("oa.auth.web-origin", () -> "http://localhost:5173");
    }

    @Test void documentationIsAvailableWithoutOpeningBusinessEndpoints() throws Exception {
        mvc.perform(get("/doc.html")).andExpect(status().isOk()).andExpect(content().contentTypeCompatibleWith("text/html"));
        mvc.perform(get("/springdoc-plus-ui/index.html")).andExpect(status().isOk());
        mvc.perform(get("/springdoc-plus-gateway/openapi/groups")).andExpect(status().isOk());
        mvc.perform(get("/springdoc-plus-gateway/ui-config")).andExpect(status().isOk())
                .andExpect(jsonPath("$.authPersist").value(false));
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk());
        mvc.perform(get("/api/v1/auth/me")).andExpect(status().isUnauthorized());
    }

    @Test void localDocumentationOriginStillRequiresCsrfHeader() throws Exception {
        org.mockito.Mockito.when(loginService.refresh(null))
                .thenThrow(new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.UNAUTHORIZED));
        for (String path : java.util.List.of("/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/logout")) {
            mvc.perform(post(path).header("Origin", "http://127.0.0.1:8080"))
                    .andExpect(status().isForbidden());
            mvc.perform(post(path).header("Origin", "http://127.0.0.1:8081").header("X-OA-CSRF", "1"))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(post("/api/v1/auth/refresh").header("Origin", "http://127.0.0.1:8080")
                .header("X-OA-CSRF", "1")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/logout").header("Origin", "http://127.0.0.1:8080")
                .header("X-OA-CSRF", "1")).andExpect(status().isOk());
        mvc.perform(post("/api/v1/auth/refresh").header("Origin", "http://localhost:5173")
                .header("X-OA-CSRF", "1")).andExpect(status().isUnauthorized());
    }

    @Test void localDocumentationCanLogInAndRefresh() throws Exception {
        var first = new EmployeeLoginService.LoginTokens("access-one", "refresh-one", 60);
        var second = new EmployeeLoginService.LoginTokens("access-two", "refresh-two", 60);
        org.mockito.Mockito.when(loginService.authenticate("test-user", "test-password")).thenReturn(first);
        org.mockito.Mockito.when(loginService.refresh("refresh-one")).thenReturn(second);
        var response = mvc.perform(post("/api/v1/auth/login").header("Origin", "http://127.0.0.1:8080")
                .header("X-OA-CSRF", "1").contentType("application/json")
                .content("{\"loginName\":\"test-user\",\"password\":\"test-password\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.accessToken").value("access-one"))
                .andReturn().getResponse();
        var cookie = response.getCookie("oa_refresh");
        org.assertj.core.api.Assertions.assertThat(cookie).isNotNull();
        mvc.perform(post("/api/v1/auth/refresh").header("Origin", "http://127.0.0.1:8080")
                .header("X-OA-CSRF", "1").cookie(cookie))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.accessToken").value("access-two"));
    }
}
