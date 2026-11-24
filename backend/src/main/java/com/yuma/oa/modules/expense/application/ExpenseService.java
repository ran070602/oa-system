package com.yuma.oa.modules.expense.application;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.common.exception.*;
import com.yuma.oa.modules.approval.application.*;
import com.yuma.oa.modules.approval.infrastructure.ApprovalOperationStore;
import com.yuma.oa.modules.expense.domain.ExpenseRequest;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.organization.infrastructure.ApplicantLockMapper;
import java.security.MessageDigest;
import java.sql.Statement;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.RuntimeService;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class ExpenseService {
    private final JdbcTemplate jdbc;
    private final ApplicantLockMapper applicants;
    private final ApproverDirectory approvers;
    private final ApprovalOperationStore store;
    private final ApprovalOperations operations;
    private final RuntimeService runtime;
    private final ObjectMapper json;
    public record Receipt(String applicationId,String submittedAt) {}
    public record Node(String nodeKey,String nodeName,String assigneeName) {}
    public record Summary(String applicationId,String businessType,String applicantId,String applicantName,String departmentName,
            String budgetDepartmentId,String budgetDepartmentName,String expenseType,String requestedAmount,String status,
            String submittedAt,Node currentNode,String taskId) {}
    public record Detail(Summary application,List<ApprovalOperations.Event> history,String currentTaskId,List<String> allowedActions) {}
    public record Done(Summary application,String taskId,String action,String handledAt,String comment) {}
    private record Previous(long id,byte[] fingerprint,LocalDateTime created) {}

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public Receipt submit(long actorId,ExpenseRequest request) {
        var form=request.validated();var fingerprint=fingerprint(form);
        applicants.requireLock(actorId);
        if(store.person(actorId)==null)throw new BusinessException(ErrorCode.FORBIDDEN);
        var old=jdbc.query("SELECT id,request_fingerprint,created_at FROM oa_expense_application WHERE applicant_id=? AND request_id=?",
                (r,n)->new Previous(r.getLong(1),r.getBytes(2),r.getObject(3,LocalDateTime.class)),actorId,form.requestId());
        if(!old.isEmpty()) {
            var row=old.getFirst();if(!MessageDigest.isEqual(row.fingerprint(),fingerprint))throw new BusinessException(ErrorCode.IDEMPOTENCY_KEY_REUSED);
            return new Receipt(Long.toString(row.id()),format(row.created()));
        }
        validateDepartment(form.budgetDepartmentId());
        var people=approvers.resolveApprovers(actorId,ApproverDirectory.ApprovalType.EXPENSE);
        var key=new GeneratedKeyHolder();
        jdbc.update(connection->{
            var statement=connection.prepareStatement("INSERT INTO oa_expense_application(applicant_id,budget_department_id,expense_type,requested_amount,request_id,request_fingerprint) VALUES(?,?,?,?,?,?)",Statement.RETURN_GENERATED_KEYS);
            statement.setLong(1,actorId);statement.setLong(2,form.budgetDepartmentId());statement.setString(3,form.expenseType());
            statement.setBigDecimal(4,form.requestedAmount());statement.setString(5,form.requestId());statement.setBytes(6,fingerprint);return statement;
        },key);
        long id=Objects.requireNonNull(key.getKey()).longValue();
        var vars=new HashMap<String,Object>();vars.put("firstApprover",people.getFirst().employeeNo());
        vars.put("secondApprover",people.size()>1?people.get(1).employeeNo():null);
        var process=runtime.startProcessInstanceByKey("oaExpenseV1","expense:"+id,vars);
        if(jdbc.update("UPDATE oa_expense_application SET process_instance_id=? WHERE id=? AND process_instance_id IS NULL",process.getId(),id)!=1)
            throw new IllegalStateException("Expense process link failed");
        return new Receipt(Long.toString(id),format(jdbc.queryForObject("SELECT created_at FROM oa_expense_application WHERE id=?",LocalDateTime.class,id)));
    }
    public List<Node> preview(long actorId,ExpenseRequest request) {
        var form=request.validated();validateDepartment(form.budgetDepartmentId());
        if(store.person(actorId)==null)throw new BusinessException(ErrorCode.FORBIDDEN);
        var people=approvers.resolveApprovers(actorId,ApproverDirectory.ApprovalType.EXPENSE);
        var result=new ArrayList<Node>();
        for(int i=0;i<people.size();i++)result.add(new Node(i==0?"firstApproval":"secondApproval",i==0?"直属负责人审批":"财务复核",people.get(i).name()));
        return List.copyOf(result);
    }
    private static final String FROM="""
        FROM oa_expense_application a JOIN org_employee e ON e.id=a.applicant_id
        JOIN org_department d ON d.id=e.department_id JOIN org_department budget ON budget.id=a.budget_department_id
        LEFT JOIN ACT_RU_TASK t ON t.PROC_INST_ID_=a.process_instance_id
        LEFT JOIN org_employee assignee ON assignee.employee_no=t.ASSIGNEE_
        LEFT JOIN ACT_HI_VARINST v ON v.PROC_INST_ID_=a.process_instance_id AND v.NAME_='leaveOutcome'
        """;
    @Transactional(readOnly=true)
    public PageResult<Summary> mine(long actor,long page,int size){return list("a.applicant_id=?",actor,false,page,size);}
    @Transactional(readOnly=true)
    public PageResult<Summary> todo(long actor,long page,int size){
        operations.requireTodoAccess(ApprovalBusiness.EXPENSE,actor);
        return list("t.ASSIGNEE_=?",store.person(actor).no(),true,page,size);
    }
    @Transactional(readOnly=true)
    public Detail detail(long id,long actor,String actorNo,boolean admin,boolean withdraw) {
        var app=store.application(ApprovalBusiness.EXPENSE,id,false);if(app==null)throw new BusinessException(ErrorCode.NOT_FOUND);
        var row=list("a.id=?",id,true,1,1).records().getFirst();
        var allowed=operations.allowed(ApprovalBusiness.EXPENSE,row.taskId(),actor);
        if(app.applicantId()!=actor&&!admin&&allowed.isEmpty()&&!operations.participated(ApprovalBusiness.EXPENSE,id,actor))throw new BusinessException(ErrorCode.FORBIDDEN);
        var events=new ArrayList<ApprovalOperations.Event>();events.add(new ApprovalOperations.Event("SUBMIT",row.applicantName(),null,row.submittedAt(),null));
        events.addAll(operations.events(ApprovalBusiness.EXPENSE,id));
        var actions=new ArrayList<>(allowed);if(app.applicantId()==actor&&withdraw&&row.taskId()!=null)actions.add("WITHDRAW");
        return new Detail(withTask(row,allowed.isEmpty()?null:row.taskId()),List.copyOf(events),allowed.isEmpty()?null:row.taskId(),List.copyOf(actions));
    }
    @Transactional(readOnly=true)
    public PageResult<Done> done(long actor,long page,int size) {
        var events=operations.done(ApprovalBusiness.EXPENSE,actor,page,size);
        return new PageResult<>(page,size,events.total(),events.records().stream().map(e->new Done(list("a.id=?",e.applicationId(),false,1,1).records().getFirst(),
                e.taskId(),e.action(),format(e.occurredAt()),e.comment())).toList());
    }
    private PageResult<Summary> list(String scope,Object arg,boolean task,long page,int size) {
        if(page<1||size<1||size>100||page>Long.MAX_VALUE/size)throw new BusinessException(ErrorCode.INVALID_ARGUMENT);
        long total=Objects.requireNonNull(jdbc.queryForObject("SELECT COUNT(*) "+FROM+" WHERE "+scope,Long.class,arg));
        var records=jdbc.query("SELECT a.*,e.name applicant_name,d.name department_name,budget.name budget_name,t.ID_ task_id,t.TASK_DEF_KEY_ node_key,t.NAME_ node_name,assignee.name assignee_name,v.TEXT_ outcome "+FROM+" WHERE "+scope+" ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?",(r,n)->{
            String taskId=r.getString("task_id"),status=taskId==null?r.getString("outcome"):"PENDING";
            if(status==null)throw new IllegalStateException("Missing expense process state");
            return new Summary(r.getString("id"),"expense",r.getString("applicant_id"),r.getString("applicant_name"),r.getString("department_name"),
                r.getString("budget_department_id"),r.getString("budget_name"),r.getString("expense_type"),r.getBigDecimal("requested_amount").toPlainString(),status,
                format(r.getObject("created_at",LocalDateTime.class)),taskId==null?null:new Node(r.getString("node_key"),r.getString("node_name"),r.getString("assignee_name")),task?taskId:null);
        },arg,size,(page-1)*size);
        return new PageResult<>(page,size,total,records);
    }
    private Summary withTask(Summary r,String task){return new Summary(r.applicationId(),r.businessType(),r.applicantId(),r.applicantName(),r.departmentName(),r.budgetDepartmentId(),r.budgetDepartmentName(),r.expenseType(),r.requestedAmount(),r.status(),r.submittedAt(),r.currentNode(),task);}
    private void validateDepartment(long id){if(jdbc.queryForObject("SELECT COUNT(*) FROM org_department WHERE id=?",Long.class,id)==0)throw new BusinessException(ErrorCode.INVALID_ARGUMENT,Map.of("budgetDepartmentId","请选择有效部门"));}
    private byte[] fingerprint(ExpenseRequest request){try{return MessageDigest.getInstance("SHA-256").digest(json.writeValueAsBytes(request));}catch(java.security.NoSuchAlgorithmException|com.fasterxml.jackson.core.JsonProcessingException e){throw new IllegalStateException(e);}}
    private String format(LocalDateTime value){return value.atOffset(ZoneOffset.ofHours(8)).toString();}
}
