package com.yuma.oa.modules.approval.infrastructure.flowable;

import java.util.Map;
import java.util.UUID;
import javax.sql.DataSource;
import org.flowable.engine.*;
import org.flowable.spring.SpringProcessEngineConfiguration;
import org.flowable.task.api.Task;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.TransactionAwareDataSourceProxy;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@ActiveProfiles("flowable-test")
class FlowableSandboxIT {
    @Autowired RepositoryService repository;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;
    @Autowired HistoryService history;
    @Autowired JdbcTemplate jdbc;
    @Autowired SpringProcessEngineConfiguration engine;
    @Autowired PlatformTransactionManager transactions;

    private String start(String businessKey) {
        return runtime.startProcessInstanceByKey(FlowableDebugController.PROCESS_KEY, businessKey,
                Map.of("applicantId", "E003", "firstApproverId", "E002", "secondApproverId", "E001")).getId();
    }

    private Task active(String processId) {
        return tasks.createTaskQuery().processInstanceId(processId).active().singleResult();
    }

    @Test
    void deploysAndExecutesExactlyTwoSerialTasks() {
        var definition = repository.createProcessDefinitionQuery()
                .processDefinitionKey(FlowableDebugController.PROCESS_KEY).latestVersion().singleResult();
        assertThat(definition.getDeploymentId()).isNotBlank();
        var key = "IT-" + UUID.randomUUID();
        var id = start(key);
        var instance = runtime.createProcessInstanceQuery().processInstanceId(id).singleResult();
        assertThat(instance.getBusinessKey()).isEqualTo(key);
        var first = active(id);
        assertThat(first.getTaskDefinitionKey()).isEqualTo("departmentApproval");
        assertThat(first.getAssignee()).isEqualTo("E002");
        tasks.complete(first.getId());
        assertThat(tasks.createTaskQuery().taskId(first.getId()).count()).isZero();
        var second = active(id);
        assertThat(second.getTaskDefinitionKey()).isEqualTo("superiorApproval");
        assertThat(second.getAssignee()).isEqualTo("E001");
        tasks.complete(second.getId());
        assertThat(active(id)).isNull();
        assertThat(runtime.createProcessInstanceQuery().processInstanceId(id).count()).isZero();
        assertThat(history.createHistoricProcessInstanceQuery().processInstanceId(id).finished().count()).isOne();
        assertThat(history.createHistoricTaskInstanceQuery().processInstanceId(id).finished().count()).isEqualTo(2);
    }

    @Test
    void jdbcWriteAndFlowableTaskRollbackTogether() {
        DataSource source = engine.getDataSource();
        if (source instanceof TransactionAwareDataSourceProxy proxy) {
            source = proxy.getTargetDataSource();
        }
        assertThat(source).isSameAs(jdbc.getDataSource());
        assertThat(engine.getTransactionManager()).isSameAs(transactions);
        assertThat(jdbc.queryForObject("SELECT DATABASE()", String.class)).isEqualTo("oa_flowable_test");
        jdbc.execute("CREATE TABLE IF NOT EXISTS flowable_tx_probe (id CHAR(36) PRIMARY KEY) ENGINE=InnoDB");
        var key = UUID.randomUUID().toString();
        var id = start("TX-" + key);
        var first = active(id);
        assertThatThrownBy(() -> new TransactionTemplate(transactions).executeWithoutResult(status -> {
            jdbc.update("INSERT INTO flowable_tx_probe(id) VALUES (?)", key);
            tasks.complete(first.getId());
            assertThat(active(id).getTaskDefinitionKey()).isEqualTo("superiorApproval");
            throw new IllegalStateException("rollback probe");
        })).isInstanceOf(IllegalStateException.class).hasMessage("rollback probe");
        assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM flowable_tx_probe WHERE id=?", Long.class, key)).isZero();
        assertThat(active(id).getId()).isEqualTo(first.getId());
        assertThat(active(id).getTaskDefinitionKey()).isEqualTo("departmentApproval");
        // Finish this fixture after verifying rollback so it does not pollute the Apifox inbox.
        tasks.complete(first.getId());
        tasks.complete(active(id).getId());
    }
}
