package com.yuma.oa.modules.collaboration;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface CollaborationMapper {
    record Report(String id, String authorId, String authorName, LocalDate reportDate, String completed,
                  String nextPlan, String blockers, LocalDateTime submittedAt, int revision) {}
    record Task(String id, String creatorId, String assigneeId, String assigneeName, String title,
                String description, LocalDate dueDate, String status, LocalDateTime createdAt) {}

    String REPORT = "SELECT CAST(r.id AS CHAR) AS id, CAST(r.author_id AS CHAR) AS author_id, "
            + "e.name AS author_name,r.report_date,r.completed,r.next_plan,r.blockers,r.submitted_at,r.revision ";
    String REPORT_FROM = " FROM oa_daily_report r JOIN org_employee e ON e.id=r.author_id ";
    String REPORT_SCOPE = " WHERE ((#{team}=FALSE AND r.author_id=#{employee}) OR "
            + "(#{team}=TRUE AND e.direct_manager_id=#{employee} AND r.submitted_at IS NOT NULL)) ";
    String TASK = "SELECT CAST(t.id AS CHAR) AS id, CAST(t.creator_id AS CHAR) AS creator_id, "
            + "CAST(t.assignee_id AS CHAR) AS assignee_id,e.name AS assignee_name,t.title,t.description,t.due_date,t.status,t.created_at "
            + "FROM oa_work_task t JOIN org_employee e ON e.id=t.assignee_id ";
    String TASK_SCOPE = " WHERE ((#{created}=TRUE AND t.creator_id=#{employee}) OR (#{created}=FALSE AND t.assignee_id=#{employee})) ";

    @Select(REPORT + REPORT_FROM + REPORT_SCOPE + " ORDER BY r.report_date DESC,r.id DESC LIMIT #{size} OFFSET #{offset}")
    List<Report> reports(long employee, boolean team, int size, long offset);

    @Select("SELECT COUNT(*)" + REPORT_FROM + REPORT_SCOPE)
    long countReports(long employee, boolean team);

    @Select(REPORT + REPORT_FROM + " WHERE r.id=#{id} AND (r.author_id=#{employee} OR "
            + "(e.direct_manager_id=#{employee} AND r.submitted_at IS NOT NULL))")
    Report report(long id, long employee);

    @Select(REPORT + REPORT_FROM + " WHERE r.author_id=#{employee} AND r.report_date=#{date}")
    Report ownReport(long employee, LocalDate date);

    @Insert("""
            INSERT INTO oa_daily_report (author_id,report_date,completed,next_plan,blockers)
            VALUES (#{employee},#{date},#{completed},#{nextPlan},#{blockers})
            """)
    void insertReport(long employee, LocalDate date, String completed, String nextPlan, String blockers);

    @Update("""
            UPDATE oa_daily_report SET completed=#{completed},next_plan=#{nextPlan},blockers=#{blockers},revision=revision+1
            WHERE id=#{id} AND author_id=#{employee} AND submitted_at IS NULL AND revision=#{revision}
            """)
    int updateReport(long id, long employee, int revision, String completed, String nextPlan, String blockers);

    @Update("""
            UPDATE oa_daily_report SET submitted_at=#{now},revision=revision+1
            WHERE id=#{id} AND author_id=#{employee} AND submitted_at IS NULL AND revision=#{revision}
              AND completed <> ''
            """)
    int submitReport(long id, long employee, int revision, LocalDateTime now);

    @Insert("""
            INSERT INTO oa_work_task (creator_id,assignee_id,title,description,due_date,created_at)
            SELECT #{employee},e.id,#{title},#{description},#{dueDate},#{now}
            FROM org_employee e JOIN sys_user u ON u.id=e.user_id
            WHERE e.id=#{assignee} AND u.enabled=1 AND e.employment_status='ACTIVE'
              AND (e.id=#{employee} OR e.direct_manager_id=#{employee})
            """)
    int insertTask(long employee, long assignee, String title, String description, LocalDate dueDate, LocalDateTime now);

    @Select("SELECT LAST_INSERT_ID()")
    long lastInsertedId();

    @Select(TASK + " WHERE t.id=#{id} AND (t.creator_id=#{employee} OR t.assignee_id=#{employee})")
    Task task(long id, long employee);

    @Select(TASK + TASK_SCOPE + " ORDER BY t.id DESC LIMIT #{size} OFFSET #{offset}")
    List<Task> tasks(long employee, boolean created, int size, long offset);

    @Select("SELECT COUNT(*) FROM oa_work_task t " + TASK_SCOPE)
    long countTasks(long employee, boolean created);

    @Update("""
            UPDATE oa_work_task SET status=#{next}
            WHERE id=#{id} AND status=#{previous}
              AND ((#{next}='CANCELLED' AND creator_id=#{employee})
                OR (#{next}<>'CANCELLED' AND assignee_id=#{employee}))
            """)
    int changeTask(long id, long employee, String previous, String next);

    @Insert("""
            INSERT INTO oa_work_task_event (task_id,actor_id,status,occurred_at)
            VALUES (#{id},#{employee},#{status},#{now})
            """)
    void recordTask(long id, long employee, String status, LocalDateTime now);
}
