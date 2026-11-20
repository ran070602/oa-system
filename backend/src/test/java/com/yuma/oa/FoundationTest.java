package com.yuma.oa;

import com.yuma.oa.modules.organization.application.EmployeeDirectory;
import com.yuma.oa.modules.organization.infrastructure.OrganizationMapper;
import com.yuma.oa.modules.system.infrastructure.LoginAccountMapper;
import com.yuma.oa.modules.system.infrastructure.AuthSessionMapper;
import jakarta.validation.Validator;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.mockito.Mockito.when;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import com.fasterxml.jackson.databind.ObjectMapper;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FoundationTest {
    @MockitoBean LoginAccountMapper accounts;
    @MockitoBean EmployeeDirectory employees;
    @MockitoBean OrganizationMapper organization;
    @MockitoBean com.yuma.oa.modules.organization.infrastructure.ContactDirectoryMapper contacts;
    @MockitoBean AuthSessionMapper sessions;
    @MockitoBean org.springframework.jdbc.core.JdbcTemplate jdbc;
    @MockitoBean org.springframework.transaction.PlatformTransactionManager transactions;
    @Autowired MockMvc mvc;
    @Autowired Validator validator;
    @Autowired ObjectMapper json;
    @Autowired EmployeeLoginService login;
    @Autowired org.springframework.security.oauth2.jwt.JwtEncoder jwtEncoder;

    @DynamicPropertySource
    static void jwtKey(DynamicPropertyRegistry properties) {
        properties.add("AUTH_JWT_SECRET", () -> java.util.Base64.getEncoder()
                .encodeToString(new byte[32]));
        properties.add("oa.auth.web-origin", () -> "http://localhost:5173");
    }

    @Test void enforcesPageLimits() {
        assertThat(validator.validate(new com.yuma.oa.common.api.PageQuery(0,101))).hasSize(2);
    }
    @Test void anonymousIsRejected() throws Exception {
        mvc.perform(get("/api/v1/auth/me")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/auth/profile")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/password").cookie(new jakarta.servlet.http.Cookie("oa_refresh", "cookie-only")))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/employees")).andExpect(status().isUnauthorized());
        mvc.perform(get("/doc.html")).andExpect(status().isUnauthorized());
        mvc.perform(get("/springdoc-plus-ui/index.html")).andExpect(status().isUnauthorized());
        mvc.perform(get("/springdoc-plus-gateway/ui-config")).andExpect(status().isUnauthorized());
    }
    @Test void csrfChecksOriginAndCustomHeader() throws Exception {
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/refresh"))
                .andExpect(status().isForbidden());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/refresh")
                .header("Origin", "https://attacker.example").header("X-OA-CSRF", "1"))
                .andExpect(status().isForbidden());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/refresh")
                .header("Origin", "http://127.0.0.1:8080").header("X-OA-CSRF", "1"))
                .andExpect(status().isForbidden());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/refresh")
                .header("Origin", "http://localhost:5173").header("X-OA-CSRF", "1"))
                .andExpect(status().isUnauthorized());
    }

    @Test void databaseFailureDoesNotBecomeAuthenticationFailure() throws Exception {
        var now = java.time.Instant.now();
        var claims = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder()
                .issuer("oa-system").subject("3").claim("sid", java.util.UUID.randomUUID().toString())
                .issuedAt(now).expiresAt(now.plusSeconds(60)).build();
        var header = org.springframework.security.oauth2.jwt.JwsHeader
                .with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build();
        var token = jwtEncoder.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(header, claims))
                .getTokenValue();
        when(sessions.active(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.eq(3L)))
                .thenThrow(new org.springframework.dao.DataAccessResourceFailureException("database unavailable"));
        mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"));
    }
    @Test void invalidBearerIsRejected() throws Exception {
        mvc.perform(get("/api/v1/auth/me").header("Authorization","Bearer invalid"))
                .andExpect(status().isUnauthorized());
    }
    @Test void expiredBearerIsRejected() throws Exception {
        var now = java.time.Instant.now();
        var claims = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder()
                .issuer("oa-system").subject("3").issuedAt(now.minusSeconds(3600))
                .expiresAt(now.minusSeconds(1800)).build();
        var header = org.springframework.security.oauth2.jwt.JwsHeader
                .with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build();
        var token = jwtEncoder.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(header, claims))
                .getTokenValue();
        mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized());
    }
    @Test void expiredBearerDoesNotBlockLogout() throws Exception {
        var now = java.time.Instant.now();
        var claims = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder()
                .issuer("oa-system").subject("3").issuedAt(now.minusSeconds(3600))
                .expiresAt(now.minusSeconds(1800)).build();
        var header = org.springframework.security.oauth2.jwt.JwsHeader
                .with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build();
        var token = jwtEncoder.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(header, claims)).getTokenValue();
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/auth/logout")
                .header("Origin", "http://localhost:5173").header("X-OA-CSRF", "1")
                .header("Authorization", "Bearer " + token)).andExpect(status().isOk());
    }
    @Test void apiContractIsAvailable() throws Exception {
        mvc.perform(get("/v3/api-docs")).andExpect(status().isOk())
                .andExpect(jsonPath("$.paths['/api/v1/auth/login'].post").exists());
    }

    @Test void loginAndLiveAuthorization() throws Exception {
        when(transactions.getTransaction(org.mockito.ArgumentMatchers.any()))
                .thenReturn(new org.springframework.transaction.support.SimpleTransactionStatus());
        String password = java.util.UUID.randomUUID().toString();
        String hash = new BCryptPasswordEncoder().encode(password);
        when(accounts.credentials("demo.engineer")).thenReturn(new LoginAccountMapper.Credentials(3, hash));
        when(accounts.lockLoginPassword(3)).thenReturn(hash);
        when(accounts.enabled(3)).thenReturn(true);
        when(sessions.active(org.mockito.ArgumentMatchers.anyString(), org.mockito.ArgumentMatchers.eq(3L))).thenReturn(true);
        when(employees.findActive(3)).thenReturn(new EmployeeDirectory.Employee(
                3, "E003", "技术部员工", "TECH", "技术部", "职员"));
        when(accounts.roles(3)).thenReturn(java.util.List.of("EMPLOYEE"));
        when(accounts.permissions(3)).thenReturn(java.util.List.of("leave.submit","leave.withdraw"));
        var response = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .post("/api/v1/auth/login").header("Origin", "http://localhost:5173")
                .header("X-OA-CSRF", "1").contentType("application/json")
                .content(json.writeValueAsBytes(java.util.Map.of("loginName","demo.engineer","password",password))))
                .andExpect(status().isOk()).andReturn().getResponse();
        String token = json.readTree(response.getContentAsString()).path("data").path("accessToken").asText();
        mvc.perform(get("/api/v1/auth/me").header("Authorization","Bearer "+token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.employeeNo").value("E003"))
                .andExpect(jsonPath("$.data.passwordHash").doesNotExist());
        when(employees.findActiveProfile(3)).thenReturn(new EmployeeDirectory.Profile("E003", "技术部员工",
                null, null, "TECH", "技术部", "职员", "E002", "直属负责人", java.time.LocalDate.of(2025, 1, 2)));
        mvc.perform(get("/api/v1/auth/profile").param("userId", "42").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.employeeNo").value("E003"))
                .andExpect(jsonPath("$.data.directManagerEmployeeNo").value("E002"))
                .andExpect(jsonPath("$.data.hireDate").value("2025-01-02"));
        mvc.perform(get("/api/v1/employees").header("Authorization","Bearer "+token))
                .andExpect(status().isForbidden());
        when(accounts.enabled(3)).thenReturn(false);
        mvc.perform(get("/api/v1/auth/me").header("Authorization","Bearer "+token))
                .andExpect(status().isUnauthorized());
    }
    @Test void disabledAndDepartedAccountsCannotLogIn() {
        when(transactions.getTransaction(org.mockito.ArgumentMatchers.any()))
                .thenReturn(new org.springframework.transaction.support.SimpleTransactionStatus());
        String password = java.util.UUID.randomUUID().toString();
        when(accounts.credentials("disabled")).thenReturn(null);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> login.authenticate("disabled", password))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
        when(accounts.credentials("departed")).thenReturn(new LoginAccountMapper.Credentials(
                9, new BCryptPasswordEncoder().encode(password)));
        when(employees.findActive(9)).thenReturn(null);
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> login.authenticate("departed", password))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
    }
}
