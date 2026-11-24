package com.yuma.oa.modules.leave.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.modules.leave.infrastructure.LeaveQueryRepository;
import com.yuma.oa.modules.leave.infrastructure.LeaveHistoryRepository;
import com.yuma.oa.modules.leave.application.LeaveActionService;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1")
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class LeaveQueryController {
    private final LeaveQueryRepository queries;
    private final EmployeeLoginService login;
    private final com.yuma.oa.modules.approval.application.ApprovalOperations operations;
    private final LeaveHistoryRepository history;
    private final LeaveActionService actions;
    public record Decision(String action, String comment) {}

    /** 按分页条件查询当前员工的申请。 */
    @GetMapping("/leave-applications")
    public ApiResponse<PageResult<LeaveQueryRepository.Summary>> mine(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(queries.mine(employee.id(), page, size));
    }

    /** 查询当前员工有权办理的待办任务。 */
    @GetMapping("/approval-tasks")
    public ApiResponse<?> todo(@AuthenticationPrincipal Jwt jwt, org.springframework.security.core.Authentication authentication,
            @RequestParam String scope, @RequestParam(defaultValue="1") long page,
            @RequestParam(defaultValue="20") int size) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        if ("done".equals(scope)) return ApiResponse.success(history.done(employee.id(), page, size));
        if (!"todo".equals(scope)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        operations.requireTodoAccess(com.yuma.oa.modules.approval.application.ApprovalBusiness.LEAVE,employee.id());
        return ApiResponse.success(queries.todo(employee.employeeNo(), page, size));
    }

    /** 按当前员工的权限和参与关系读取单据详情。 */
    @GetMapping("/leave-applications/{id}")
    public ApiResponse<LeaveHistoryRepository.Detail> detail(@PathVariable long id, @AuthenticationPrincipal Jwt jwt,
            org.springframework.security.core.Authentication auth) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(history.detail(id,employee.id(),employee.employeeNo(),has(auth,"ROLE_SYSTEM_ADMIN"),has(auth,"leave.decide"),has(auth,"leave.withdraw")));
    }

    /** 核对当前任务归属后，在同一事务内记录审批事件并推进流程。 */
    @PostMapping("/approval-tasks/{taskId}/complete")

    public ApiResponse<Void> complete(@PathVariable String taskId, @RequestBody Decision decision, @AuthenticationPrincipal Jwt jwt) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.complete(taskId, employee.id(), employee.employeeNo(), employee.name(), decision.action(), decision.comment());
        return ApiResponse.success(null);
    }

    /** 锁定申请后校验申请人身份和流程状态，再撤回流程。 */
    @PostMapping("/leave-applications/{id}/withdraw")
    @PreAuthorize("hasAuthority('leave.withdraw')")
    public ApiResponse<Void> withdraw(@PathVariable long id, @AuthenticationPrincipal Jwt jwt) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.withdraw(id, employee.id(), employee.name());
        return ApiResponse.success(null);
    }

    /** 检查当前认证信息是否包含所需权限点。 */
    private boolean has(org.springframework.security.core.Authentication auth, String authority) {
        return auth.getAuthorities().stream().anyMatch(item -> authority.equals(item.getAuthority()));
    }
}
