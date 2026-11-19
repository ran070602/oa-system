package com.yuma.oa;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@org.springframework.test.context.ActiveProfiles("auth-only")
@SpringBootTest
@AutoConfigureMockMvc
@EnabledIfEnvironmentVariable(named = "OA_AUTH_IT", matches = "1")
class AuthHttpDatabaseTest {
    private static final String ORIGIN = "http://localhost:5173";
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired org.springframework.security.oauth2.jwt.JwtEncoder jwtEncoder;
    @Autowired org.springframework.jdbc.core.JdbcTemplate jdbc;

    @DynamicPropertySource
    static void config(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:3306/oa_auth_test");
        properties.add("spring.datasource.username", () -> System.getenv("OA_AUTH_IT_USERNAME"));
        properties.add("spring.datasource.password", () -> System.getenv("OA_AUTH_IT_PASSWORD"));
        properties.add("AUTH_JWT_SECRET", () -> java.util.Base64.getEncoder().encodeToString(new byte[32]));
        properties.add("oa.auth.web-origin", () -> ORIGIN);
    }

    @Test void expiredBearerDoesNotPreventServerSessionRevocation() throws Exception {
        String password = System.getenv("OA_AUTH_IT_EMP_PASSWORD");
        var response = mvc.perform(post("/api/v1/auth/login").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                .contentType("application/json").content(json.writeValueAsBytes(
                        java.util.Map.of("loginName", "demo.engineer", "password", password))))
                .andExpect(status().isOk()).andReturn().getResponse();
        var cookie = response.getCookie("oa_refresh");
        assertThat(cookie).isNotNull();
        String sessionId = cookie.getValue().substring(0, 36);
        String access = json.readTree(response.getContentAsString()).path("data").path("accessToken").asText();
        var now = java.time.Instant.now();
        var claims = org.springframework.security.oauth2.jwt.JwtClaimsSet.builder()
                .issuer("oa-system").subject("3").issuedAt(now.minusSeconds(3600))
                .expiresAt(now.minusSeconds(1800)).build();
        var header = org.springframework.security.oauth2.jwt.JwsHeader
                .with(org.springframework.security.oauth2.jose.jws.MacAlgorithm.HS256).build();
        String expired = jwtEncoder.encode(org.springframework.security.oauth2.jwt.JwtEncoderParameters.from(header, claims)).getTokenValue();
        try {
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .header("Authorization", "Bearer " + expired).cookie(cookie)).andExpect(status().isOk());
            assertThat(jdbc.queryForObject("SELECT revoked_at IS NOT NULL FROM sys_auth_session WHERE id = ?", Boolean.class, sessionId)).isTrue();
            mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + access)).andExpect(status().isUnauthorized());
            mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .cookie(cookie)).andExpect(status().isUnauthorized());
        } finally {
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1").cookie(cookie));
        }
    }

    @Test void loginRefreshAndLogoutInvalidateOldAccessTokens() throws Exception {
        String password = System.getenv("OA_AUTH_IT_EMP_PASSWORD");
        if (password == null) throw new IllegalStateException("Isolated demo account credential required");
        var login = mvc.perform(post("/api/v1/auth/login").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                        .header("Authorization", "Bearer invalid")
                        .contentType("application/json").content(json.writeValueAsBytes(
                                java.util.Map.of("loginName", "demo.engineer", "password", password))))
                .andExpect(status().isOk()).andReturn().getResponse();
        var firstCookie = login.getCookie("oa_refresh");
        assertThat(firstCookie).isNotNull();
        assertThat(login.getHeader("Set-Cookie")).contains("HttpOnly", "Secure", "SameSite=Strict");
        String access = json.readTree(login.getContentAsString()).path("data").path("accessToken").asText();
        mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + access))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.employeeNo").value("E003"));
        var refresh = mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                        .header("Authorization", "Bearer invalid")
                        .cookie(firstCookie)).andExpect(status().isOk()).andReturn().getResponse();
        var secondCookie = refresh.getCookie("oa_refresh");
        assertThat(secondCookie).isNotNull();
        assertThat(secondCookie.getValue()).isNotEqualTo(firstCookie.getValue());
        var retried = mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                .cookie(firstCookie)).andExpect(status().isOk()).andReturn().getResponse();
        assertThat(retried.getCookie("oa_refresh").getValue()).isEqualTo(secondCookie.getValue());
        mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                .cookie(secondCookie)).andExpect(status().isOk());
        mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + access))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                .cookie(secondCookie)).andExpect(status().isUnauthorized());
    }

    @Test void concurrentRefreshReturnsSameCookieAndDoesNotReactivateAfterLogout() throws Exception {
        String password = System.getenv("OA_AUTH_IT_EMP_PASSWORD");
        var login = mvc.perform(post("/api/v1/auth/login").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                        .contentType("application/json").content(json.writeValueAsBytes(
                                java.util.Map.of("loginName", "demo.engineer", "password", password))))
                .andExpect(status().isOk()).andReturn().getResponse();
        var initialCookie = login.getCookie("oa_refresh");
        assertThat(initialCookie).isNotNull();
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var ready = new java.util.concurrent.CountDownLatch(2);
            var start = new java.util.concurrent.CountDownLatch(1);
            java.util.concurrent.Callable<org.springframework.mock.web.MockHttpServletResponse> request = () -> {
                ready.countDown();
                if (!start.await(10, java.util.concurrent.TimeUnit.SECONDS)) throw new IllegalStateException("timed out");
                return mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN)
                        .header("X-OA-CSRF", "1").cookie(initialCookie)).andReturn().getResponse();
            };
            var first = pool.submit(request);
            var second = pool.submit(request);
            assertThat(ready.await(10, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            start.countDown();
            var a = first.get(20, java.util.concurrent.TimeUnit.SECONDS);
            var b = second.get(20, java.util.concurrent.TimeUnit.SECONDS);
            assertThat(java.util.List.of(a.getStatus(), b.getStatus())).containsExactlyInAnyOrder(200, 200);
            var winningCookie = a.getCookie("oa_refresh");
            assertThat(winningCookie).isNotNull();
            assertThat(b.getCookie("oa_refresh").getValue()).isEqualTo(winningCookie.getValue());
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .cookie(initialCookie)).andExpect(status().isOk());
            mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .cookie(winningCookie)).andExpect(status().isUnauthorized());
        } finally {
            pool.shutdownNow();
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .cookie(initialCookie));
        }
    }

    @Test void concurrentLogoutAndRefreshCannotReactivateTheSession() throws Exception {
        String password = System.getenv("OA_AUTH_IT_EMP_PASSWORD");
        var login = mvc.perform(post("/api/v1/auth/login").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                        .contentType("application/json").content(json.writeValueAsBytes(
                                java.util.Map.of("loginName", "demo.engineer", "password", password))))
                .andExpect(status().isOk()).andReturn().getResponse();
        var cookie = login.getCookie("oa_refresh");
        assertThat(cookie).isNotNull();
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            var ready = new java.util.concurrent.CountDownLatch(2);
            var start = new java.util.concurrent.CountDownLatch(1);
            java.util.function.Function<String, java.util.concurrent.Callable<org.springframework.mock.web.MockHttpServletResponse>> call =
                    path -> () -> {
                        ready.countDown();
                        if (!start.await(10, java.util.concurrent.TimeUnit.SECONDS)) throw new IllegalStateException("timed out");
                        return mvc.perform(post(path).header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                                .cookie(cookie)).andReturn().getResponse();
                    };
            var refresh = pool.submit(call.apply("/api/v1/auth/refresh"));
            var logout = pool.submit(call.apply("/api/v1/auth/logout"));
            assertThat(ready.await(10, java.util.concurrent.TimeUnit.SECONDS)).isTrue();
            start.countDown();
            var refreshResponse = refresh.get(20, java.util.concurrent.TimeUnit.SECONDS);
            assertThat(logout.get(20, java.util.concurrent.TimeUnit.SECONDS).getStatus()).isEqualTo(200);
            assertThat(refreshResponse.getStatus()).isIn(200, 401);
            if (refreshResponse.getStatus() == 200) {
                var rotatedCookie = refreshResponse.getCookie("oa_refresh");
                assertThat(rotatedCookie).isNotNull();
                String access = json.readTree(refreshResponse.getContentAsString()).path("data").path("accessToken").asText();
                mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + access))
                        .andExpect(status().isUnauthorized());
                mvc.perform(post("/api/v1/auth/refresh").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                        .cookie(rotatedCookie)).andExpect(status().isUnauthorized());
            }
        } finally {
            pool.shutdownNow();
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1").cookie(cookie));
        }
    }

    @Test void logoutOnlyRevokesOneDevice() throws Exception {
        String password = System.getenv("OA_AUTH_IT_EMP_PASSWORD");
        String body = json.writeValueAsString(java.util.Map.of("loginName", "demo.engineer", "password", password));
        var first = mvc.perform(post("/api/v1/auth/login").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                .contentType("application/json").content(body)).andExpect(status().isOk()).andReturn().getResponse();
        var second = mvc.perform(post("/api/v1/auth/login").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                .contentType("application/json").content(body)).andExpect(status().isOk()).andReturn().getResponse();
        var firstCookie = first.getCookie("oa_refresh");
        var secondCookie = second.getCookie("oa_refresh");
        assertThat(firstCookie).isNotNull();
        assertThat(secondCookie).isNotNull();
        String secondAccess = json.readTree(second.getContentAsString()).path("data").path("accessToken").asText();
        try {
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .cookie(firstCookie)).andExpect(status().isOk());
            mvc.perform(get("/api/v1/auth/me").header("Authorization", "Bearer " + secondAccess))
                    .andExpect(status().isOk());
        } finally {
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .cookie(firstCookie));
            mvc.perform(post("/api/v1/auth/logout").header("Origin", ORIGIN).header("X-OA-CSRF", "1")
                    .cookie(secondCookie));
        }
    }
}
