package com.oa;

import com.oa.modules.organization.application.EmployeeDirectory;
import com.oa.modules.organization.infrastructure.OrganizationMapper;
import com.oa.modules.system.infrastructure.AuthSessionMapper;
import com.oa.modules.system.infrastructure.LoginAccountMapper;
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
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles({"test", "local"})
class LocalDocumentationTest {
    @MockitoBean LoginAccountMapper accounts;
    @MockitoBean EmployeeDirectory employees;
    @MockitoBean OrganizationMapper organization;
    @MockitoBean AuthSessionMapper sessions;
    @MockitoBean org.springframework.transaction.PlatformTransactionManager transactions;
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
}
