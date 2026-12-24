package com.yuma.oa.modules.approval.infrastructure;

import com.yuma.oa.modules.approval.application.ApprovalBusiness;
import com.yuma.oa.common.api.PageResult;
import java.time.LocalDateTime;
import java.util.*;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class ApprovalOperationStore {
    private final JdbcTemplate jdbc;
    public record Application(long id,long applicantId,String processId) {}
    public record Person(long id,String no,String name,String department,boolean canDecide) {}
    public record Event(long id,long applicationId,String action,long actorId,String actorName,String nodeKey,
            String nodeName,LocalDateTime occurredAt,String comment,String taskId,String taskKind,
            String targetEmployeeId,String targetEmployeeName) {}
    public Application application(ApprovalBusiness b, long id, boolean lock) {
        var args = new ArrayList<Object>(); args.add(id); if(b.typed) args.add(b.code);
        return jdbc.query("SELECT id,applicant_id,process_instance_id FROM "+b.table+" WHERE id=?"+
                (b.typed?" AND business_type=?":"")+(lock?" FOR UPDATE":""),
                (r,n)->new Application(r.getLong(1),r.getLong(2),r.getString(3)),args.toArray()).stream().findFirst().orElse(null);
    }
    public Application byProcess(ApprovalBusiness b,String process) {
        var ids=jdbc.queryForList("SELECT id FROM "+b.table+" WHERE process_instance_id=?"+(b.typed?" AND business_type=?":""),
                Long.class,b.typed?new Object[]{process,b.code}:new Object[]{process});
        return ids.isEmpty()?null:application(b,ids.getFirst(),false);
    }
    private static final String PEOPLE="""
        SELECT e.id,e.employee_no,e.name employee_name,d.name department_name,
        EXISTS(SELECT 1 FROM sys_user_role ur JOIN sys_role_permission rp ON rp.role_id=ur.role_id
          JOIN sys_permission p ON p.id=rp.permission_id WHERE ur.user_id=e.user_id AND p.permission_code='leave.decide') can_decide
        FROM org_employee e JOIN sys_user u ON u.id=e.user_id JOIN org_department d ON d.id=e.department_id
        WHERE e.employment_status='ACTIVE' AND u.enabled=1
        """;
    public Person person(long id) { return people(" AND e.id=?",id).stream().findFirst().orElse(null); }
    public Person person(String no) { return people(" AND e.employee_no=?",no).stream().findFirst().orElse(null); }
    private List<Person> people(String suffix,Object... args) {
        return jdbc.query(PEOPLE+suffix,(r,n)->new Person(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),r.getBoolean(5)),args);
    }
    public PageResult<Person> candidates(long applicant,long actor,String next,String scheduledSigner,boolean transfer,String keyword,long page,int size) {
        // LOCATE 使用文字匹配，用户输入的 %/_ 不被当作通配符。
        String sql="SELECT * FROM ("+PEOPLE+" AND e.id NOT IN (?,?) AND (? IS NULL OR e.employee_no<>?) AND (? IS NULL OR e.employee_no<>?) AND (LOCATE(?,e.name)>0 OR LOCATE(?,e.employee_no)>0)) people"+(transfer?" WHERE can_decide=1":"");
        var args=new ArrayList<Object>(Arrays.asList(applicant,actor,next,next,scheduledSigner,scheduledSigner,keyword,keyword));
        long count=Objects.requireNonNull(jdbc.queryForObject("SELECT COUNT(*) FROM ("+sql+") counted",Long.class,args.toArray()));
        args.add(size);args.add((page-1)*size);
        var records=jdbc.query(sql+" ORDER BY employee_no,id LIMIT ? OFFSET ?",
                (r,n)->new Person(r.getLong(1),r.getString(2),r.getString(3),r.getString(4),r.getBoolean(5)),args.toArray());
        return new PageResult<>(page,size,count,records);
    }
    public void record(ApprovalBusiness b,Application app,Person actor,String action,String taskId,String nodeKey,
            String nodeName,String kind,Person target,String comment) {
        if(Set.of("APPROVE","REJECT","WITHDRAW").contains(action)) {
            jdbc.update("INSERT INTO "+b.eventTable+"(application_id,actor_id,actor_name,action,task_id,node_name,comment_text) VALUES(?,?,?,?,?,?,?)",
                    app.id(),actor.id(),actor.name(),action,taskId,nodeName,comment);
        }
        jdbc.update("""
            INSERT INTO oa_approval_operation_event(business_type,application_id,process_instance_id,actor_id,actor_name,
              action,task_id,node_key,node_name,task_kind,target_employee_id,target_employee_name,comment_text)
            VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
            """,b.code,app.id(),app.processId(),actor.id(),actor.name(),action,taskId,nodeKey,nodeName,kind,
                target==null?null:target.id(),target==null?null:target.name(),comment);
    }
    public List<Event> events(ApprovalBusiness b,Long applicationId,Long actorId) {
        var query=eventQuery(b,applicationId,actorId);
        return readEvents(query.sql()+" ORDER BY occurred_at,id,task_id",query.args());
    }
    public PageResult<Event> done(ApprovalBusiness b,long actorId,long page,int size) {
        var query=eventQuery(b,null,actorId);
        long count=Objects.requireNonNull(jdbc.queryForObject("SELECT COUNT(*) FROM ("+query.sql()+") counted",Long.class,query.args().toArray()));
        var args=new ArrayList<>(query.args());args.add(size);args.add((page-1)*size);
        var records=readEvents(query.sql()+" ORDER BY occurred_at DESC,id DESC,task_id DESC LIMIT ? OFFSET ?",args);
        return new PageResult<>(page,size,count,records);
    }
    private record EventQuery(String sql,List<Object> args) {}
    private EventQuery eventQuery(ApprovalBusiness b,Long applicationId,Long actorId) {
        // 保留旧事件：新常规动作同时写业务审计与扩展审计，但投影只展示一次。
        String legacy="SELECT e.id,e.application_id,e.action,e.actor_id,e.actor_name,t.TASK_DEF_KEY_ node_key,e.node_name,e.occurred_at,e.comment_text,e.task_id,'BUSINESS' task_kind,NULL target_employee_id,NULL target_employee_name FROM "+b.eventTable+
                " e JOIN "+b.table+" a ON a.id=e.application_id LEFT JOIN ACT_HI_TASKINST t ON t.ID_=e.task_id WHERE NOT EXISTS (SELECT 1 FROM oa_approval_operation_event o WHERE o.business_type=? AND o.application_id=e.application_id AND o.action=e.action AND (o.task_id=e.task_id OR (o.task_id IS NULL AND e.task_id IS NULL)))";
        var args=new ArrayList<Object>(); args.add(b.code);
        if(b.typed){legacy+=" AND a.business_type=?";args.add(b.code);}
        String query="SELECT * FROM ("+legacy+" UNION ALL SELECT id,application_id,action,actor_id,actor_name,node_key,node_name,occurred_at,comment_text,task_id,task_kind,target_employee_id,target_employee_name FROM oa_approval_operation_event WHERE business_type=?) events WHERE 1=1";
        args.add(b.code);
        if(applicationId!=null){query+=" AND application_id=?";args.add(applicationId);}
        if(actorId!=null){query+=" AND actor_id=? AND action<>'WITHDRAW'";args.add(actorId);}
        return new EventQuery(query,args);
    }
    private List<Event> readEvents(String sql,List<Object> args) {
        return jdbc.query(sql,(r,n)->new Event(r.getLong("id"),r.getLong("application_id"),r.getString("action"),r.getLong("actor_id"),
                r.getString("actor_name"),r.getString("node_key"),r.getString("node_name"),r.getObject("occurred_at",LocalDateTime.class),
                r.getString("comment_text"),r.getString("task_id"),r.getString("task_kind"),r.getString("target_employee_id"),r.getString("target_employee_name")),args.toArray());
    }
}
