package com.yuma.oa.modules.im;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!flowable-test")
@RequestMapping("/api/v1/im")
@RequiredArgsConstructor
public class ImController {
    private final ImService service;
    private final EmployeeLoginService login;
    public record Direct(long employeeId) {}
    public record Send(String clientMessageId, String content) {}
    public record Read(long sequence) {}

    @GetMapping("/conversations")
    public ApiResponse<?> conversations(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "1") long page, @RequestParam(defaultValue = "30") int size) {
        return ApiResponse.success(service.conversations(employee(jwt), page, size));
    }

    @PostMapping("/conversations/direct")
    public ApiResponse<?> direct(@AuthenticationPrincipal Jwt jwt, @RequestBody Direct request) {
        return ApiResponse.success(service.openDirect(employee(jwt), request.employeeId()));
    }

    @GetMapping("/unread")
    public ApiResponse<Long> unread(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponse.success(service.unread(employee(jwt)));
    }

    @GetMapping("/conversations/{id}/messages")
    public ApiResponse<?> messages(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
            @RequestParam(required = false) Long before, @RequestParam(required = false) Long after,
            @RequestParam(defaultValue = "50") int size) {
        return ApiResponse.success(service.messages(employee(jwt), id, before, after, size));
    }

    @PostMapping("/conversations/{id}/messages")
    public ApiResponse<?> send(@AuthenticationPrincipal Jwt jwt, @PathVariable long id, @RequestBody Send request) {
        return ApiResponse.success(service.send(employee(jwt), id, request.clientMessageId(), request.content()));
    }

    @PostMapping("/messages/{id}/recall")
    public ApiResponse<?> recall(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        service.recall(employee(jwt), id);
        return ApiResponse.success(null);
    }

    @PostMapping("/conversations/{id}/read")
    public ApiResponse<?> read(@AuthenticationPrincipal Jwt jwt, @PathVariable long id, @RequestBody Read request) {
        service.read(employee(jwt), id, request.sequence());
        return ApiResponse.success(null);
    }

    private long employee(Jwt jwt) {
        return login.current(Long.parseLong(jwt.getSubject())).id();
    }
}
