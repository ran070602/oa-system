package com.yuma.oa.modules.personnel.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.personnel.application.*;
import com.yuma.oa.modules.personnel.domain.StaffApplicationRequest;
import com.yuma.oa.modules.personnel.domain.StaffApplicationType;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/staff-applications/{type}")
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class StaffApplicationController {
    private final EmployeeLoginService login;
    private final com.yuma.oa.modules.approval.application.ApprovalOperations operations;
    private final StaffApplicationService submissions;
    private final StaffApplicationActionService actions;
    private final StaffApplicationQueries queries;
    public record Decision(String action, String comment) {}

    @PostMapping
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<?> submit(@PathVariable String type, @AuthenticationPrincipal Jwt jwt, @RequestBody StaffApplicationRequest request) {
        return ApiResponse.success(submissions.submit(StaffApplicationType.fromPath(type), login.current(Long.parseLong(jwt.getSubject())).id(), request));
    }
    @PostMapping("/preview")
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<?> preview(@PathVariable String type, @AuthenticationPrincipal Jwt jwt, @RequestBody StaffApplicationRequest request) {
        return ApiResponse.success(submissions.preview(StaffApplicationType.fromPath(type), login.current(Long.parseLong(jwt.getSubject())).id(), request));
    }
    @GetMapping
    public ApiResponse<?> mine(@PathVariable String type, @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.mine(StaffApplicationType.fromPath(type), login.current(Long.parseLong(jwt.getSubject())).id(), page, size));
    }
    @GetMapping("/todo")

    public ApiResponse<?> todo(@PathVariable String type, @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        operations.requireTodoAccess(com.yuma.oa.modules.approval.application.ApprovalBusiness.from(type),login.current(Long.parseLong(jwt.getSubject())).id());
        return ApiResponse.success(queries.todo(StaffApplicationType.fromPath(type), login.current(Long.parseLong(jwt.getSubject())).employeeNo(), page, size));
    }
    @GetMapping("/done")
    public ApiResponse<?> done(@PathVariable String type, @AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.done(StaffApplicationType.fromPath(type), login.current(Long.parseLong(jwt.getSubject())).id(), page, size));
    }
    @GetMapping("/{id}")
    public ApiResponse<?> detail(@PathVariable String type, @PathVariable long id, @AuthenticationPrincipal Jwt jwt, Authentication authentication) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(queries.detail(StaffApplicationType.fromPath(type), id, employee.id(), employee.employeeNo(),
                has(authentication,"ROLE_SYSTEM_ADMIN"), has(authentication,"leave.decide"), has(authentication,"leave.withdraw")));
    }
    @PostMapping("/tasks/{taskId}/complete")

    public ApiResponse<Void> complete(@PathVariable String type, @PathVariable String taskId,
            @AuthenticationPrincipal Jwt jwt, @RequestBody Decision decision) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.complete(StaffApplicationType.fromPath(type), taskId, employee.id(), employee.employeeNo(), employee.name(), decision.action(), decision.comment());
        return ApiResponse.success(null);
    }
    @PostMapping("/{id}/withdraw")
    @PreAuthorize("hasAuthority('leave.withdraw')")
    public ApiResponse<Void> withdraw(@PathVariable String type, @PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.withdraw(StaffApplicationType.fromPath(type), id, employee.id(), employee.name());
        return ApiResponse.success(null);
    }
    private boolean has(Authentication authentication, String authority) {
        return authentication.getAuthorities().stream().anyMatch(value -> authority.equals(value.getAuthority()));
    }
}
