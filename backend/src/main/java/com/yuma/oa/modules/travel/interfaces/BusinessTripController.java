package com.yuma.oa.modules.travel.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import com.yuma.oa.modules.travel.application.BusinessTripActionService;
import com.yuma.oa.modules.travel.application.BusinessTripService;
import com.yuma.oa.modules.travel.domain.BusinessTripRequest;
import com.yuma.oa.modules.travel.infrastructure.BusinessTripQueryRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/business-trips")
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class BusinessTripController {
    private final EmployeeLoginService login;
    private final com.yuma.oa.modules.approval.application.ApprovalOperations operations;
    private final BusinessTripService trips;
    private final BusinessTripActionService actions;
    private final BusinessTripQueryRepository queries;
    public record Decision(String action, String comment) {}

    /** 以当前员工身份提交出差申请。 */
    @PostMapping
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<BusinessTripService.Receipt> submit(@AuthenticationPrincipal Jwt jwt, @RequestBody BusinessTripRequest request) {
        return ApiResponse.success(trips.submit(login.current(Long.parseLong(jwt.getSubject())).id(), request));
    }

    /** 按分页条件查询当前员工的申请。 */
    @GetMapping
    public ApiResponse<?> mine(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.mine(login.current(Long.parseLong(jwt.getSubject())).id(),page,size));
    }

    /** 查询当前员工有权办理的待办任务。 */
    @GetMapping("/todo")

    public ApiResponse<?> todo(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        operations.requireTodoAccess(com.yuma.oa.modules.approval.application.ApprovalBusiness.TRIP,login.current(Long.parseLong(jwt.getSubject())).id());
        return ApiResponse.success(queries.todo(login.current(Long.parseLong(jwt.getSubject())).employeeNo(),page,size));
    }

    /** 按当前员工的权限和参与关系读取单据详情。 */
    @GetMapping("/{id}")
    public ApiResponse<?> detail(@AuthenticationPrincipal Jwt jwt, @PathVariable long id, org.springframework.security.core.Authentication authentication) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(queries.detail(id,employee.id(),employee.employeeNo(),has(authentication,"ROLE_SYSTEM_ADMIN"),has(authentication,"leave.decide"),has(authentication,"leave.withdraw")));
    }

    /** 按办理时间查询当前员工的已办记录。 */
    @GetMapping("/done")
    public ApiResponse<?> done(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.done(login.current(Long.parseLong(jwt.getSubject())).id(),page,size));
    }

    /** 核对当前任务归属后，在同一事务内记录审批事件并推进流程。 */
    @PostMapping("/tasks/{taskId}/complete")

    public ApiResponse<Void> complete(@AuthenticationPrincipal Jwt jwt, @PathVariable String taskId, @RequestBody Decision decision) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.complete(taskId,employee.id(),employee.employeeNo(),employee.name(),decision.action(),decision.comment());
        return ApiResponse.success(null);
    }

    /** 锁定申请后校验申请人身份和流程状态，再撤回流程。 */
    @PostMapping("/{id}/withdraw")
    @PreAuthorize("hasAuthority('leave.withdraw')")
    public ApiResponse<Void> withdraw(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.withdraw(id,employee.id(),employee.name());
        return ApiResponse.success(null);
    }

    /** 检查当前认证信息是否包含所需权限点。 */
    private boolean has(org.springframework.security.core.Authentication authentication, String authority) {
        return authentication.getAuthorities().stream().anyMatch(item -> authority.equals(item.getAuthority()));
    }
}
