package com.oa;

import com.oa.common.api.PageQuery;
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
    @Autowired MockMvc mvc;
    @Autowired Validator validator;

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
