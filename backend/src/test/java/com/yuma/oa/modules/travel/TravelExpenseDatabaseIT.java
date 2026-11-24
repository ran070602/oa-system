package com.yuma.oa.modules.travel;

import com.yuma.oa.modules.travel.application.TravelExpenseAttachmentService;
import com.yuma.oa.modules.travel.application.TravelExpenseDraftService;
import com.yuma.oa.modules.travel.infrastructure.TravelExpenseQueryRepository;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.OffsetDateTime;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;

@SpringBootTest
@EnabledIfEnvironmentVariable(named="OA_LEAVE_IT",matches="1")
class TravelExpenseDatabaseIT {
    static final Path ROOT = Path.of(System.getProperty("java.io.tmpdir"),"oa-expense-test-"+java.util.UUID.randomUUID());
    @Autowired TravelExpenseDraftService drafts;
    @Autowired TravelExpenseAttachmentService attachments;
    @Autowired TravelExpenseQueryRepository queries;
    @Autowired PlatformTransactionManager transactions;
    @Autowired com.yuma.oa.modules.travel.application.TravelExpenseSubmissionService submissions;
    @Autowired com.yuma.oa.modules.travel.application.TravelExpenseActionService actions;
    @Autowired org.flowable.engine.TaskService tasks;
    @Autowired org.flowable.engine.RuntimeService runtime;

    @Test void directSubmissionBindsFilesAndReplaysWithoutStartingAnotherProcess() throws Exception {
        var start = OffsetDateTime.parse("2020-01-01T09:00:00+08:00");
        var key = java.util.UUID.randomUUID().toString();
        var request = new com.yuma.oa.modules.travel.domain.TravelExpenseRequest("OTHER", start, start.plusHours(72), null, "fixture", key);
        var file = new MockMultipartFile("files", "receipt.pdf", "application/pdf", "%PDF-test".getBytes());
        var modified = new MockMultipartFile("files", "receipt.pdf", "application/pdf", "%PDF-updated".getBytes());
        var ids = new String[2];
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            try {
                var receipt = submissions.submitForm(3, request, java.util.List.of(file), attachments);
                ids[0] = receipt.applicationId();
                assertThat(submissions.submitForm(3, request, java.util.List.of(file), attachments)).isEqualTo(receipt);
                var files = attachments.list(3, Long.parseLong(ids[0]));
                assertThat(files).hasSize(1);
                ids[1] = files.getFirst().id();
                assertThat(attachments.download(3, ids[1]).bytes()).isEqualTo(file.getBytes());
                var process = runtime.createProcessInstanceQuery().processInstanceBusinessKey("expense:" + ids[0]).singleResult();
                assertThat(tasks.createTaskQuery().processInstanceId(process.getId()).singleResult().getAssignee()).isEqualTo("E002");
                tx.setRollbackOnly();
            } catch (java.io.IOException failure) { throw new java.io.UncheckedIOException(failure); }
        });
        assertThat(Files.exists(ROOT.resolve(ids[1]))).isFalse();
        assertThat(runtime.createProcessInstanceQuery().processInstanceBusinessKey("expense:" + ids[0]).count()).isZero();
        assertThatThrownBy(() -> attachments.list(3, Long.parseLong(ids[0])))
                .isInstanceOf(org.springframework.web.server.ResponseStatusException.class);

        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            assertThatThrownBy(() -> {
                submissions.submitForm(3, request, java.util.List.of(file), attachments);
                submissions.submitForm(3, request, java.util.List.of(modified), attachments);
            }).isInstanceOfSatisfying(com.yuma.oa.common.exception.BusinessException.class, failure ->
                    assertThat(failure.code()).isEqualTo("IDEMPOTENCY_KEY_REUSED"));
            tx.setRollbackOnly();
        });
    }

    @org.junit.jupiter.params.ParameterizedTest
    @org.junit.jupiter.params.provider.ValueSource(ints = {71, 72, 73})
    void financeReviewEndsExpenseProcess(int hours) {
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            var start = OffsetDateTime.parse("2020-01-01T09:00:00+08:00");
            var key = java.util.UUID.randomUUID().toString();
            var draft = new TravelExpenseDraftService.Request("OTHER", start, start.plusHours(hours), null, "fixture", key);
            long id = Long.parseLong(drafts.create(3, draft));
            submissions.submit(3, id, key);
            var process = runtime.createProcessInstanceQuery().processInstanceBusinessKey("expense:" + id).singleResult();
            var task = tasks.createTaskQuery().processInstanceId(process.getId()).singleResult();
            assertThat(task.getAssignee()).isEqualTo("E002");
            assertThat(queries.todo("E002", 1, 100).records()).anySatisfy(row -> {
                assertThat(row.applicationId()).isEqualTo(Long.toString(id));
                assertThat(row.taskId()).isEqualTo(task.getId());
                assertThat(row.status()).isEqualTo("PENDING");
            });
            assertThat(queries.detail(id, 2, "E002", false, true, false).allowedActions())
                    .containsExactly("APPROVE", "REJECT", "TRANSFER", "ADD_SIGN_BEFORE", "ADD_SIGN_AFTER");
            assertThatThrownBy(() -> queries.detail(id, 5, "E005", false, true, false))
                    .isInstanceOf(org.springframework.web.server.ResponseStatusException.class)
                    .hasMessageContaining("403");
            actions.complete(task.getId(), 2, "E002", "fixture", "APPROVE", null);
            var financeTask = tasks.createTaskQuery().processInstanceId(process.getId()).singleResult();
            assertThat(financeTask.getAssignee()).isEqualTo("E012");
            assertThatThrownBy(() -> actions.complete(financeTask.getId(), 2, "E002", "fixture", "APPROVE", null))
                    .isInstanceOf(com.yuma.oa.common.exception.BusinessException.class);
            actions.complete(financeTask.getId(), 12, "E012", "fixture", "APPROVE", null);
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(process.getId()).count()).isZero();
            assertThat(queries.mine(3, 1, 100).records()).anySatisfy(row -> {
                assertThat(row.applicationId()).isEqualTo(Long.toString(id));
                assertThat(row.status()).isEqualTo("APPROVED");
            });
            assertThat(queries.done(2, 1, 100).records()).anySatisfy(row -> {
                assertThat(row.taskId()).isEqualTo(task.getId());
                assertThat(row.action()).isEqualTo("APPROVE");
            });
            assertThat(queries.detail(id, 2, "E002", false, true, false).history())
                    .extracting(TravelExpenseQueryRepository.Event::action).containsExactly("SUBMIT", "APPROVE", "APPROVE");
            tx.setRollbackOnly();
        });
    }
    @DynamicPropertySource static void properties(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url",()->"jdbc:mysql://127.0.0.1:" + Integer.getInteger("oa.it.mysql.port", 3306) + "/oa_auth_test");
        p.add("spring.datasource.username",()->System.getenv("OA_AUTH_IT_USERNAME"));
        p.add("spring.datasource.password",()->System.getenv("OA_AUTH_IT_PASSWORD"));
        p.add("flowable.database-schema-update",()->"true");
        p.add("AUTH_JWT_SECRET",()->java.util.Base64.getEncoder().encodeToString(new byte[32]));
        p.add("oa.auth.web-origin",()->"http://localhost:5173");
        p.add("oa.attachments.directory",ROOT::toString);
    }
    @Test void uploadIsOwnerOnlyAndRolledBackWithDraft() {
        String[] fileId = new String[1];
        new TransactionTemplate(transactions).executeWithoutResult(status -> {
            var start = OffsetDateTime.parse("2020-01-01T09:00:00+08:00");
            var request = new TravelExpenseDraftService.Request("OTHER",start,start.plusHours(2),null,"test",java.util.UUID.randomUUID().toString());
            long id = Long.parseLong(drafts.create(3,request));
            assertThat(drafts.create(3,request)).isEqualTo(Long.toString(id));
            try {
                fileId[0] = attachments.upload(3,id,new MockMultipartFile("file","receipt.pdf","application/pdf","%PDF-test".getBytes()));
                assertThat(attachments.download(3,fileId[0]).bytes()).isEqualTo("%PDF-test".getBytes());
                assertThatThrownBy(() -> attachments.download(2,fileId[0])).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
                assertThatThrownBy(() -> attachments.upload(2,id,new MockMultipartFile("file","receipt.pdf","application/pdf","%PDF-test".getBytes()))).isInstanceOf(org.springframework.web.server.ResponseStatusException.class);
                assertThatThrownBy(() -> attachments.upload(3,id,new MockMultipartFile("file","fake.pdf","application/pdf","not a pdf".getBytes()))).isInstanceOf(RuntimeException.class);
                assertThatThrownBy(() -> attachments.upload(3,id,new MockMultipartFile("file","fake.jpg","image/jpeg","%PDF-test".getBytes()))).isInstanceOf(RuntimeException.class);
                for (int i=0; i<4; i++) attachments.upload(3,id,new MockMultipartFile("file","receipt.pdf","application/pdf","%PDF-test".getBytes()));
                assertThat(attachments.list(3,id)).hasSize(5);
                assertThatThrownBy(() -> attachments.upload(3,id,new MockMultipartFile("file","receipt.pdf","application/pdf","%PDF-test".getBytes()))).isInstanceOf(RuntimeException.class);
            } catch (java.io.IOException failure) { throw new RuntimeException(failure); }
            status.setRollbackOnly();
        });
        assertThat(Files.exists(ROOT.resolve(fileId[0]))).isFalse();
    }
}
