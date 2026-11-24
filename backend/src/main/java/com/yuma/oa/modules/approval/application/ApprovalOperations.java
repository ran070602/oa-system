package com.yuma.oa.modules.approval.application;

import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.common.exception.*;
import com.yuma.oa.modules.approval.infrastructure.ApprovalOperationStore;
import com.yuma.oa.modules.approval.infrastructure.ApprovalOperationStore.*;
import com.yuma.oa.modules.approval.infrastructure.ApprovalQueryRows;
import com.yuma.oa.modules.approval.infrastructure.flowable.FlowableTaskLockMapper;
import com.yuma.oa.modules.personnel.domain.StaffApplicationRequest;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.*;
import org.flowable.task.api.Task;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

/** 所有任务流转调用 Flowable 公共 API；任务局部变量只记录本轮操作额度与加签上下文。 */
@Service
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
@Transactional(isolation=Isolation.READ_COMMITTED)
public class ApprovalOperations {
    private final ApprovalOperationStore store;
    private final FlowableTaskLockMapper locks;
    private final TaskService tasks;
    private final RuntimeService runtime;
    private final HistoryService history;
    private static final String KIND="oa.kind", TRANSFER="oa.transferUsed", SIGN="oa.signUsed", RETURN="oa.returnNo", AFTER="oa.afterNo";
    private record Context(ApprovalBusiness business, Application app, Task task, Person actor, Map<String,Object> metadata) {}
    public record Event(String action,String actorName,String nodeName,String occurredAt,String comment,
            String targetEmployeeId,String targetEmployeeName,String taskKind) {
        public Event(String action,String actorName,String nodeName,String occurredAt,String comment) {
            this(action,actorName,nodeName,occurredAt,comment,null,null,null);
        }
    }
    public record Candidate(String employeeId,String employeeNo,String employeeName,String departmentName) {}

    public void complete(ApprovalBusiness b,String taskId,long actorId,String actorNo,String actorName,String action,String comment) {
        String opinion=StaffApplicationRequest.comment(action,comment);
        var c=context(b,taskId,actorId);
        record(c,action,null,opinion);
        String process=c.app.processId();
        if("REJECT".equals(action)) {
            runtime.setVariable(process,"leaveOutcome","REJECTED"); runtime.deleteProcessInstance(process,"REJECTED"); return;
        }
        String kind=kind(c.metadata);
        if("ADD_SIGN_BEFORE".equals(kind)) {
            var owner=eligible((String)c.metadata.get(RETURN),true,c.app.applicantId());
            var data=new HashMap<>(c.metadata);data.put(KIND,"BUSINESS");data.remove(RETURN);
            replace(c,c.task.getTaskDefinitionKey(),owner.no(),data); return;
        }
        if("BUSINESS".equals(kind) && c.metadata.get(AFTER) instanceof String no) {
            var signer=eligible(no,false,c.app.applicantId());
            var data=new HashMap<>(c.metadata);data.put(KIND,"ADD_SIGN_AFTER");data.remove(AFTER);
            replace(c,c.task.getTaskDefinitionKey(),signer.no(),data); return;
        }
        boolean last="secondApproval".equals(c.task.getTaskDefinitionKey())||runtime.getVariable(process,"secondApprover")==null;
        if(last) runtime.setVariable(process,"leaveOutcome","APPROVED");
        tasks.complete(taskId);
    }

    public void transfer(ApprovalBusiness b,String taskId,long actorId,long targetId,String comment) {
        var c=extensionContext(b,taskId,actorId,"TRANSFER",comment);
        var target=target(c,targetId,true);
        record(c,"TRANSFER",target,comment.strip());
        var data=new HashMap<>(c.metadata);data.put(TRANSFER,true);
        replace(c,c.task.getTaskDefinitionKey(),target.no(),data);
    }
    public void addSign(ApprovalBusiness b,String taskId,long actorId,long targetId,String position,String comment) {
        if(!Set.of("BEFORE","AFTER").contains(position==null?"":position)) throw invalid("position");
        String action="ADD_SIGN_"+position;
        var c=extensionContext(b,taskId,actorId,action,comment);
        var target=target(c,targetId,false);
        record(c,action,target,comment.strip());
        var data=new HashMap<>(c.metadata);data.put(SIGN,true);
        if("BEFORE".equals(position)) {
            data.put(KIND,action);data.put(RETURN,c.actor.no());
            replace(c,c.task.getTaskDefinitionKey(),target.no(),data);
        } else {
            // 后加签只安排后续任务，不代表同意。更换任务 ID，防止旧页面迟到的请求跨越本次操作。
            data.put(AFTER,target.no());
            replace(c,c.task.getTaskDefinitionKey(),c.actor.no(),data);
        }
    }
    public void returnPrevious(ApprovalBusiness b,String taskId,long actorId,String comment) {
        var c=extensionContext(b,taskId,actorId,"RETURN_PREVIOUS",comment);
        var previous=previous(c);
        if(previous==null) throw changed();
        var target=eligible(previous.actorId(),true,c.app.applicantId());
        record(c,"RETURN_PREVIOUS",target,comment.strip());
        // 回退后按实际办理人重审，不能退回初始配置人或加签人；下一轮重新获得额度。
        runtime.setVariable(c.app.processId(),"firstApprover",target.no());
        runtime.setVariable(c.app.processId(),"secondApprover",c.actor.no());
        replace(c,"firstApproval",target.no(),Map.of());
    }
    public void withdraw(ApprovalBusiness b,long id,long actorId) {
        var app=store.application(b,id,true);
        if(app==null)throw new BusinessException(ErrorCode.NOT_FOUND);
        if(app.applicantId()!=actorId)throw forbidden();
        if(app.processId()==null||runtime.createProcessInstanceQuery().processInstanceId(app.processId()).count()==0)throw changed();
        var actor=store.person(actorId);if(actor==null)throw forbidden();
        store.record(b,app,actor,"WITHDRAW",null,null,null,"BUSINESS",null,null);
        runtime.setVariable(app.processId(),"leaveOutcome","WITHDRAWN");runtime.deleteProcessInstance(app.processId(),"WITHDRAWN");
    }

    public PageResult<Candidate> candidates(ApprovalBusiness b,String taskId,long actorId,String action,String keyword,long page,int size) {
        if(!Set.of("TRANSFER","ADD_SIGN_BEFORE","ADD_SIGN_AFTER").contains(action==null?"":action))throw invalid("action");
        page(page,size);
        if(keyword!=null&&keyword.length()>100)throw invalid("keyword");
        var c=context(b,taskId,actorId);
        if(!available(c).contains(action))throw changed();
        var people=store.candidates(c.app.applicantId(),actorId,next(c),(String)c.metadata.get(AFTER),"TRANSFER".equals(action),keyword==null?"":keyword,page,size);
        return new PageResult<>(page,size,people.total(),people.records().stream()
                .map(p->new Candidate(Long.toString(p.id()),p.no(),p.name(),p.department())).toList());
    }
    @Transactional(readOnly=true)
    public List<String> allowed(ApprovalBusiness b,String taskId,long actorId) {
        if(taskId==null)return List.of();
        var task=tasks.createTaskQuery().taskId(taskId).singleResult();
        var actor=store.person(actorId);
        if(task==null||actor==null||!actor.no().equals(task.getAssignee()))return List.of();
        var app=store.byProcess(b,task.getProcessInstanceId());if(app==null)return List.of();
        var data=tasks.getVariablesLocal(taskId);
        if(!actor.canDecide()&&"BUSINESS".equals(kind(data)))return List.of();
        return available(new Context(b,app,task,actor,data));
    }
    public void requireTodoAccess(ApprovalBusiness b,long actorId) {
        var actor=store.person(actorId);if(actor==null)throw forbidden();
        if(actor.canDecide())return;
        boolean signed=tasks.createTaskQuery().taskAssignee(actor.no()).list().stream().anyMatch(t->
                !"BUSINESS".equals(kind(tasks.getVariablesLocal(t.getId())))&&store.byProcess(b,t.getProcessInstanceId())!=null);
        if(!signed)throw forbidden();
    }
    public boolean participated(ApprovalBusiness b,long id,long actorId) {
        return store.events(b,id,actorId).stream().findAny().isPresent();
    }
    public List<Event> events(ApprovalBusiness b,long id) {
        return store.events(b,id,null).stream().map(e->new Event(e.action(),e.actorName(),e.nodeName(),
                e.occurredAt().atOffset(java.time.ZoneOffset.ofHours(8)).toString(),e.comment(),e.targetEmployeeId(),e.targetEmployeeName(),e.taskKind())).toList();
    }
    public PageResult<ApprovalQueryRows.Handled> done(ApprovalBusiness b,long actorId,long page,int size) {
        page(page,size);
        var events=store.done(b,actorId,page,size);
        return new PageResult<>(page,size,events.total(),events.records().stream()
                .map(e->new ApprovalQueryRows.Handled(e.applicationId(),e.taskId(),e.action(),e.occurredAt(),e.comment())).toList());
    }
    private Context context(ApprovalBusiness b,String taskId,long actorId) {
        var actor=store.person(actorId);if(actor==null)throw forbidden();
        var task=tasks.createTaskQuery().taskId(taskId).singleResult();
        if(task==null)throw stale(b,taskId,actor);
        if(!actor.no().equals(task.getAssignee()))throw forbidden();
        var app=store.byProcess(b,task.getProcessInstanceId());if(app==null)throw forbidden();
        store.application(b,app.id(),true);
        var current=locks.lockAssignee(taskId);
        if(current.isEmpty())throw stale(b,taskId,actor);
        if(!actor.no().equals(current.getFirst()))throw forbidden();
        var data=tasks.getVariablesLocal(taskId);
        if(!actor.canDecide()&&"BUSINESS".equals(kind(data)))throw forbidden();
        if(tasks.createTaskQuery().processInstanceId(app.processId()).count()!=1)throw changed();
        return new Context(b,app,task,actor,data);
    }
    private Context extensionContext(ApprovalBusiness b,String id,long actor,String action,String comment) {
        StaffApplicationRequest.comment("REJECT",comment);
        var c=context(b,id,actor);if(!available(c).contains(action))throw changed();return c;
    }
    private List<String> available(Context c) {
        var result=new ArrayList<>(List.of("APPROVE","REJECT"));
        if(!"BUSINESS".equals(kind(c.metadata)))return result;
        if(!Boolean.TRUE.equals(c.metadata.get(TRANSFER)))result.add("TRANSFER");
        if(!Boolean.TRUE.equals(c.metadata.get(SIGN))){result.add("ADD_SIGN_BEFORE");result.add("ADD_SIGN_AFTER");}
        if(previous(c)!=null)result.add("RETURN_PREVIOUS");
        return result;
    }
    private ApprovalOperationStore.Event previous(Context c) {
        if(!"secondApproval".equals(c.task.getTaskDefinitionKey()))return null;
        return store.events(c.business,c.app.id(),null).stream().filter(e->"APPROVE".equals(e.action())&&"BUSINESS".equals(e.taskKind())&&"firstApproval".equals(e.nodeKey()))
                .reduce((a,b)->b).orElse(null);
    }
    private String next(Context c) {
        return "firstApproval".equals(c.task.getTaskDefinitionKey())?(String)runtime.getVariable(c.app.processId(),"secondApprover"):null;
    }
    private Person target(Context c,long id,boolean transfer) {
        var p=eligible(id,transfer,c.app.applicantId());
        if(p.id()==c.actor.id()||p.no().equals(next(c))||p.no().equals(c.metadata.get(AFTER)))throw unavailable();
        return p;
    }
    private Person eligible(String no,boolean permission,long applicant) {
        var p=no==null?null:store.person(no);if(p==null||p.id()==applicant||(permission&&!p.canDecide()))throw unavailable();return p;
    }
    private Person eligible(long id,boolean permission,long applicant) {
        var p=store.person(id);if(p==null||p.id()==applicant||(permission&&!p.canDecide()))throw unavailable();return p;
    }
    private void record(Context c,String action,Person target,String comment) {
        store.record(c.business,c.app,c.actor,action,c.task.getId(),c.task.getTaskDefinitionKey(),c.task.getName(),kind(c.metadata),target,comment);
    }
    private void replace(Context c,String node,String assignee,Map<String,Object> data) {
        runtime.createChangeActivityStateBuilder().processInstanceId(c.app.processId())
                .moveExecutionToActivityId(c.task.getExecutionId(),node).changeState();
        var fresh=tasks.createTaskQuery().processInstanceId(c.app.processId()).singleResult();
        if(fresh==null||fresh.getId().equals(c.task.getId()))throw new IllegalStateException("Flowable did not create a fresh task");
        tasks.setAssignee(fresh.getId(),assignee);tasks.setVariablesLocal(fresh.getId(),data);
        if(!"BUSINESS".equals(kind(data))) {
            fresh=tasks.createTaskQuery().taskId(fresh.getId()).singleResult();
            fresh.setName(("ADD_SIGN_BEFORE".equals(kind(data))?"前加签 · ":"后加签 · ")+fresh.getName());
            tasks.saveTask(fresh);
        }
    }
    private BusinessException stale(ApprovalBusiness b,String taskId,Person actor) {
        var old=history.createHistoricTaskInstanceQuery().taskId(taskId).singleResult();
        if(old!=null&&actor.no().equals(old.getAssignee())&&store.byProcess(b,old.getProcessInstanceId())!=null)
            return new BusinessException(ErrorCode.TASK_ALREADY_PROCESSED);
        return forbidden();
    }
    private String kind(Map<String,Object> data){return (String)data.getOrDefault(KIND,"BUSINESS");}
    private void page(long page,int size){if(page<1||size<1||size>100||page>Long.MAX_VALUE/size)throw invalid("page");}
    private BusinessException invalid(String field){return new BusinessException(ErrorCode.INVALID_ARGUMENT,Map.of(field,"请检查字段"));}
    private BusinessException forbidden(){return new BusinessException(ErrorCode.FORBIDDEN);}
    private BusinessException changed(){return new BusinessException(ErrorCode.APPLICATION_STATE_CHANGED);}
    private BusinessException unavailable(){return new BusinessException(ErrorCode.APPROVER_UNAVAILABLE);}
}
