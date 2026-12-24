package com.yuma.oa.modules.notification;

import java.time.LocalDateTime;
import java.util.List;
import org.apache.ibatis.annotations.*;

@Mapper
public interface NotificationMapper {
    record Row(String id, String title, String body, LocalDateTime createdAt, LocalDateTime readAt) {}

    String SCOPE = " FROM sys_notification WHERE recipient_id=#{recipient} AND (#{unreadOnly}=FALSE OR read_at IS NULL)";

    @Select("SELECT CAST(id AS CHAR) AS id,title,body,created_at,read_at" + SCOPE
            + " ORDER BY created_at DESC,id DESC LIMIT #{size} OFFSET #{offset}")
    List<Row> list(long recipient, boolean unreadOnly, int size, long offset);

    @Select("SELECT COUNT(*)" + SCOPE)
    long count(long recipient, boolean unreadOnly);

    @Update("""
            UPDATE sys_notification SET read_at=#{now}
            WHERE recipient_id=#{recipient} AND id=#{id} AND read_at IS NULL
            """)
    int markRead(long recipient, long id, LocalDateTime now);

    @Select("SELECT EXISTS(SELECT 1 FROM sys_notification WHERE recipient_id=#{recipient} AND id=#{id})")
    boolean owns(long recipient, long id);

    @Update("UPDATE sys_notification SET read_at=#{now} WHERE recipient_id=#{recipient} AND read_at IS NULL")
    int markAllRead(long recipient, LocalDateTime now);

    @Insert("""
            INSERT INTO sys_notification (recipient_id,title,body,created_at)
            SELECT u.id,#{title},#{body},#{now} FROM org_employee e JOIN sys_user u ON u.id=e.user_id
            WHERE e.id=#{employee} AND e.employment_status='ACTIVE' AND u.enabled=1
            """)
    void notifyEmployee(long employee, String title, String body, LocalDateTime now);
}
