package com.yuma.oa.modules.collaboration;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface ScheduleMapper {
    record Schedule(String id, String title, String description, LocalDateTime startAt,
                    LocalDateTime endAt, LocalDateTime cancelledAt, int revision) {}
    record Deadline(String taskId, String title, LocalDate dueDate, String status) {}

    String SELECT = "SELECT CAST(id AS CHAR) AS id,title,description,start_at,end_at,cancelled_at,revision FROM oa_personal_schedule";
    String WINDOW = " WHERE owner_id=#{owner} AND cancelled_at IS NULL AND start_at<#{to} AND end_at>#{from}";

    @Select(SELECT + " WHERE id=#{id} AND owner_id=#{owner}")
    Schedule find(long owner, long id);

    @Select(SELECT + WINDOW + " ORDER BY start_at,id LIMIT #{size} OFFSET #{offset}")
    List<Schedule> list(long owner, LocalDateTime from, LocalDateTime to, int size, long offset);

    @Select("SELECT COUNT(*) FROM oa_personal_schedule" + WINDOW)
    long count(long owner, LocalDateTime from, LocalDateTime to);

    @Insert("""
            INSERT INTO oa_personal_schedule (owner_id,title,description,start_at,end_at)
            VALUES (#{owner},#{title},#{description},#{start},#{end})
            """)
    void create(long owner, String title, String description, LocalDateTime start, LocalDateTime end);

    @Select("SELECT LAST_INSERT_ID()")
    long insertedId();

    @Update("""
            UPDATE oa_personal_schedule
            SET title=#{title},description=#{description},start_at=#{start},end_at=#{end},revision=revision+1
            WHERE id=#{id} AND owner_id=#{owner} AND cancelled_at IS NULL AND revision=#{revision}
            """)
    int edit(long owner, long id, int revision, String title, String description, LocalDateTime start, LocalDateTime end);

    @Update("""
            UPDATE oa_personal_schedule SET cancelled_at=#{now},revision=revision+1
            WHERE id=#{id} AND owner_id=#{owner} AND cancelled_at IS NULL AND revision=#{revision}
            """)
    int cancel(long owner, long id, int revision, LocalDateTime now);

    String DEADLINES = " FROM oa_work_task WHERE assignee_id=#{owner} AND status IN ('OPEN','IN_PROGRESS') "
            + "AND due_date>=#{from} AND due_date<#{to}";

    @Select("SELECT CAST(id AS CHAR) AS task_id,title,due_date,status" + DEADLINES + " ORDER BY due_date,id LIMIT #{size} OFFSET #{offset}")
    List<Deadline> deadlines(long owner, LocalDate from, LocalDate to, int size, long offset);

    @Select("SELECT COUNT(*)" + DEADLINES)
    long countDeadlines(long owner, LocalDate from, LocalDate to);
}
