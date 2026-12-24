package com.yuma.oa.modules.notification;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.api.PageResult;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!test & !flowable-test")
@RequestMapping("/api/v1/notifications")
@RequiredArgsConstructor
public class NotificationController {
    private final NotificationService notifications;

    public record UnreadCount(long unreadCount) {}
    public record ReadResult(int updatedCount) {}

    @GetMapping
    public ApiResponse<PageResult<NotificationService.Item>> list(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(defaultValue = "1") long page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(notifications.list(recipient(jwt), unreadOnly, page, size));
    }

    @GetMapping("/unread-count")
    public ApiResponse<UnreadCount> unreadCount(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponse.success(new UnreadCount(notifications.unreadCount(recipient(jwt))));
    }

    @PostMapping("/{id}/read")
    public ApiResponse<Void> markRead(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        notifications.markRead(recipient(jwt), id);
        return ApiResponse.success(null);
    }

    @PostMapping("/read-all")
    public ApiResponse<ReadResult> markAllRead(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponse.success(new ReadResult(notifications.markAllRead(recipient(jwt))));
    }

    private long recipient(Jwt jwt) { return Long.parseLong(jwt.getSubject()); }
}
