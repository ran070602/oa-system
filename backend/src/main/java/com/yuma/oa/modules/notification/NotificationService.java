package com.yuma.oa.modules.notification;

import com.yuma.oa.common.api.PageResult;
import java.time.LocalDateTime;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!test & !flowable-test")
@RequiredArgsConstructor
public class NotificationService {
    private static final ZoneOffset BEIJING = ZoneOffset.ofHours(8);
    private final NotificationMapper mapper;

    public record Item(String id, String title, String body, OffsetDateTime createdAt, OffsetDateTime readAt) {}

    @Transactional(readOnly = true)
    public PageResult<Item> list(long recipient, boolean unreadOnly, long page, int size) {
        if (page < 1 || size < 1 || size > 100 || page - 1 > Long.MAX_VALUE / size) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        long offset = (page - 1) * size;
        return new PageResult<>(page, size, mapper.count(recipient, unreadOnly),
                mapper.list(recipient, unreadOnly, size, offset).stream()
                        .map(row -> new Item(row.id(), row.title(), row.body(), row.createdAt().atOffset(BEIJING),
                                row.readAt() == null ? null : row.readAt().atOffset(BEIJING))).toList());
    }

    public long unreadCount(long recipient) { return mapper.count(recipient, true); }

    @Transactional
    public void markRead(long recipient, long id) {
        if (mapper.markRead(recipient, id, LocalDateTime.now(BEIJING)) == 0 && !mapper.owns(recipient, id)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
    }

    public int markAllRead(long recipient) { return mapper.markAllRead(recipient, LocalDateTime.now(BEIJING)); }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void taskAssigned(long assignee, String taskTitle) {
        mapper.notifyEmployee(assignee, "你收到一项协作任务", taskTitle, LocalDateTime.now(BEIJING));
    }

    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public void taskCompleted(long creator, String taskTitle) {
        mapper.notifyEmployee(creator, "你发起的协作任务已完成", taskTitle, LocalDateTime.now(BEIJING));
    }
}
