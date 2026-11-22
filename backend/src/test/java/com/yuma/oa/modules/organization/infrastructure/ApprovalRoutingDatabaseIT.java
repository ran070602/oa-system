package com.yuma.oa.modules.organization.infrastructure;

import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.organization.application.ApproverDirectory.ApprovalType;
import com.yuma.oa.modules.leave.application.LeaveSubmissionService;
import com.yuma.oa.modules.travel.application.*;
import com.yuma.oa.modules.travel.domain.*;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.stream.Stream;
import org.flowable.engine.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import static org.assertj.core.api.Assertions.*;

/** 在隔离 MySQL 上验证 15 人 × 七类规则；已有业务通过实际提交/办理服务验证。 */
@SpringBootTest
@org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc(print = org.springframework.boot.test.autoconfigure.web.servlet.MockMvcPrint.NONE)
@EnabledIfEnvironmentVariable(named="OA_LEAVE_IT",matches="1")
class ApprovalRoutingDatabaseIT {
    @Autowired ApproverDirectory directory;
    @Autowired LeaveSubmissionService leaves;
    @Autowired com.yuma.oa.modules.leave.application.LeaveActionService leaveActions;
    @Autowired BusinessTripService trips;
    @Autowired BusinessTripActionService tripActions;
    @Autowired TravelExpenseSubmissionService expenses;
    @Autowired TravelExpenseAttachmentService attachments;
    @Autowired TravelExpenseActionService expenseActions;
    @Autowired RuntimeService runtime;
    @Autowired TaskService tasks;
    @Autowired HistoryService history;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactions;
    @Autowired com.yuma.oa.modules.system.application.EmployeeLoginService login;
    @Autowired org.springframework.test.web.servlet.MockMvc mvc;

    @DynamicPropertySource static void properties(DynamicPropertyRegistry p) {
        p.add("spring.datasource.url",()->"jdbc:mysql://127.0.0.1:"+Integer.getInteger("oa.it.mysql.port",3306)+"/oa_auth_test");
        p.add("spring.datasource.username",()->System.getenv("OA_AUTH_IT_USERNAME"));
        p.add("spring.datasource.password",()->System.getenv("OA_AUTH_IT_PASSWORD"));
        p.add("flowable.database-schema-update",()->"true");
        p.add("AUTH_JWT_SECRET",()->Base64.getEncoder().encodeToString(new byte[32]));
        p.add("oa.auth.web-origin",()->"http://localhost:5173");
    }
    static Stream<Arguments> matrix() {
        return Stream.of(ApprovalType.values()).flatMap(type -> java.util.stream.IntStream.rangeClosed(1,15)
                .mapToObj(id -> Arguments.of(type,id)));
    }
    @ParameterizedTest @MethodSource("matrix")
    void routesAndRollsBack(ApprovalType type, int applicant) {
        assertThat(jdbc.queryForObject("SELECT DATABASE()",String.class)).isEqualTo("oa_auth_test");
        var processId = new String[1];
        var requestId = UUID.randomUUID().toString();
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            if(applicant==1) {
                assertThatThrownBy(()->directory.resolveApprovers(applicant,type))
                    .isInstanceOf(com.yuma.oa.common.exception.BusinessException.class);
                return;
            }
            var expected = directory.resolveApprovers(applicant,type);
            var start = OffsetDateTime.parse("2200-01-01T09:00:00+08:00");
            String applicationId;
            try {
                switch(type) {
                    case LEAVE -> {
                        applicationId=leaves.submit(applicant,new LeaveSubmissionService.Request("PERSONAL",start,start.plusHours(73),"rules fixture",requestId)).applicationId();
                        processId[0]=jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?",String.class,applicationId);
                    }
                    case BUSINESS_TRIP -> {
                        applicationId=trips.submit(applicant,new BusinessTripRequest("OTHER","上海","北京",start,start.plusHours(1),null,"rules fixture",null,requestId)).applicationId();
                        processId[0]=jdbc.queryForObject("SELECT process_instance_id FROM oa_business_trip WHERE id=?",String.class,applicationId);
                    }
                    case TRAVEL_EXPENSE -> {
                        applicationId=expenses.submitForm(applicant,new TravelExpenseRequest("OTHER",start.minusYears(200),start.minusYears(200).plusHours(1),null,"rules fixture",requestId),List.of(),attachments).applicationId();
                        processId[0]=runtime.createProcessInstanceQuery().processInstanceBusinessKey("expense:"+applicationId).singleResult().getId();
                    }
                    default -> {
                        // 尚无业务入口的四类：验证公共规则与引擎变量契约，不伪造业务表单。
                        var vars=new HashMap<String,Object>();
                        vars.put("firstApprover",expected.getFirst().employeeNo());
                        vars.put("secondApprover",expected.size()>1?expected.get(1).employeeNo():null);
                        processId[0]=runtime.startProcessInstanceByKey("oaBusinessTripV1","routing-fixture:"+requestId,vars).getId();
                    }
                }
            } catch(java.io.IOException e) { throw new java.io.UncheckedIOException(e); }
            for(var person:expected) {
                var task=tasks.createTaskQuery().processInstanceId(processId[0]).singleResult();
                assertThat(task.getAssignee()).isEqualTo(person.employeeNo());
                assertThat(task.getAssignee()).isNotEqualTo("E%03d".formatted(applicant));
                switch(type) {
                    case LEAVE -> leaveActions.complete(task.getId(),person.employeeId(),person.employeeNo(),person.name(),"APPROVE",null);
                    case BUSINESS_TRIP -> tripActions.complete(task.getId(),person.employeeId(),person.employeeNo(),person.name(),"APPROVE",null);
                    case TRAVEL_EXPENSE -> expenseActions.complete(task.getId(),person.employeeId(),person.employeeNo(),person.name(),"APPROVE",null);
                    default -> tasks.complete(task.getId());
                }
            }
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(processId[0]).count()).isZero();
            assertThat(history.createHistoricTaskInstanceQuery().processInstanceId(processId[0]).finished().count()).isEqualTo(expected.size());
        });
        if(processId[0]!=null) {
            assertThat(history.createHistoricProcessInstanceQuery().processInstanceId(processId[0]).count()).isZero();
            for(var table:List.of("oa_leave_application","oa_business_trip","oa_travel_expense_draft"))
                assertThat(jdbc.queryForObject("SELECT COUNT(*) FROM "+table+" WHERE request_id=?",Long.class,requestId)).isZero();
        }
    }
    @Test void financeReviewersHavePermissionAndInvalidManagerFailsClosed() {
        for(var no:List.of("E013","E014")) assertThat(jdbc.queryForObject("""
            SELECT COUNT(*) FROM org_employee e JOIN sys_user_role ur ON ur.user_id=e.user_id
            JOIN sys_role_permission rp ON rp.role_id=ur.role_id JOIN sys_permission p ON p.id=rp.permission_id
            WHERE e.employee_no=? AND p.permission_code='leave.decide'
            """,Long.class,no)).isEqualTo(1);
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            jdbc.update("UPDATE sys_user SET enabled=0 WHERE id=(SELECT user_id FROM org_employee WHERE employee_no='E002')");
            assertThatThrownBy(()->directory.resolveApprovers(3,ApprovalType.BUSINESS_TRIP)).isInstanceOf(com.yuma.oa.common.exception.BusinessException.class);
        });
    }

    @ParameterizedTest @ValueSource(ints={12,13,14})
    void financeExceptionsAreActionableThroughAuthenticatedHttp(int applicant) {
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            try {
                var start=OffsetDateTime.parse("2020-01-01T09:00:00+08:00");
                var receipt=expenses.submitForm(applicant,new TravelExpenseRequest("OTHER",start,start.plusHours(1),null,"finance fixture",UUID.randomUUID().toString()),List.of(),attachments);
                var process=runtime.createProcessInstanceQuery().processInstanceBusinessKey("expense:"+receipt.applicationId()).singleResult();
                var outsider=login.authenticate("demo.engineer",System.getenv("OA_LEAVE_IT_EMP_PASSWORD")).accessToken();
                for(var person:directory.resolveApprovers(applicant,ApprovalType.TRAVEL_EXPENSE)) {
                    var task=tasks.createTaskQuery().processInstanceId(process.getId()).singleResult();
                    var username=jdbc.queryForObject("SELECT u.login_name FROM org_employee e JOIN sys_user u ON u.id=e.user_id WHERE e.employee_no=?",String.class,person.employeeNo());
                    var token=login.authenticate(username,System.getenv("OA_LEAVE_IT_EMP_PASSWORD")).accessToken();
                    assertThat(decide(task.getId(),outsider)).isEqualTo(403);
                    assertThat(tasks.createTaskQuery().taskId(task.getId()).count()).isEqualTo(1);
                    assertThat(decide(task.getId(),token)).isEqualTo(200);
                    assertThat(decide(task.getId(),token)).isEqualTo(409);
                }
                assertThat(runtime.createProcessInstanceQuery().processInstanceId(process.getId()).count()).isZero();
            } catch(Exception e) { throw new IllegalStateException(e); }
        });
    }

    private int decide(String taskId,String token) throws Exception {
        return mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/v1/travel-expenses/tasks/"+taskId+"/complete")
            .header("Authorization","Bearer "+token).contentType("application/json").content("{\"action\":\"APPROVE\"}"))
            .andReturn().getResponse().getStatus();
    }

    @Test void existingTwoLevelLeaveSnapshotRemainsActionable() {
        new TransactionTemplate(transactions).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            var start=OffsetDateTime.parse("2201-01-01T09:00:00+08:00");
            var receipt=leaves.submit(3,new LeaveSubmissionService.Request("PERSONAL",start,start.plusHours(72),"legacy fixture",UUID.randomUUID().toString()));
            var process=jdbc.queryForObject("SELECT process_instance_id FROM oa_leave_application WHERE id=?",String.class,receipt.applicationId());
            // 仅在回滚测试事务中还原旧版本发起时保存的变量，模拟存量二级流程。
            runtime.setVariable(process,"secondApprover","E001");
            leaveActions.complete(tasks.createTaskQuery().processInstanceId(process).singleResult().getId(),2,"E002","fixture","APPROVE",null);
            assertThat(tasks.createTaskQuery().processInstanceId(process).singleResult().getAssignee()).isEqualTo("E001");
            leaveActions.withdraw(Long.parseLong(receipt.applicationId()),3,"fixture");
            assertThat(runtime.createProcessInstanceQuery().processInstanceId(process).count()).isZero();
        });
    }
}
