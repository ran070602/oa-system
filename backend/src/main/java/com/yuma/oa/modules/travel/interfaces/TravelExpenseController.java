package com.yuma.oa.modules.travel.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import com.yuma.oa.modules.travel.application.TravelExpenseActionService;
import com.yuma.oa.modules.travel.application.TravelExpenseSubmissionService;
import com.yuma.oa.modules.travel.infrastructure.TravelExpenseQueryRepository;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * 差旅报销审批接口。提交的报销单由草稿接口（/api/v1/travel-expense-drafts）先创建，附件仍挂在草稿上。
 * 权限沿用出差：提交 leave.submit、办理 leave.decide、撤回 leave.withdraw。
 */
@RestController
@RequestMapping("/api/v1/travel-expenses")
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseController {
    private final EmployeeLoginService login;
    private final TravelExpenseSubmissionService submissions;
    private final TravelExpenseActionService actions;
    private final TravelExpenseQueryRepository queries;
    /** 提交审批请求体：前端以字符串传草稿 ID，接口层校验格式后交给服务层。 */
    public record Submission(String draftId, String requestId) {}
    public record Decision(String action, String comment) {}

    @PostMapping
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<TravelExpenseSubmissionService.Receipt> submit(@AuthenticationPrincipal Jwt jwt, @RequestBody Submission submission) {
        return ApiResponse.success(submissions.submit(login.current(Long.parseLong(jwt.getSubject())).id(),draftId(submission.draftId()),submission.requestId()));
    }

    @GetMapping
    public ApiResponse<?> mine(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.mine(login.current(Long.parseLong(jwt.getSubject())).id(),page,size));
    }

    @GetMapping("/todo")
    @PreAuthorize("hasAuthority('leave.decide')")
    public ApiResponse<?> todo(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.todo(login.current(Long.parseLong(jwt.getSubject())).employeeNo(),page,size));
    }

    @GetMapping("/{id}")
    public ApiResponse<?> detail(@AuthenticationPrincipal Jwt jwt, @PathVariable long id, org.springframework.security.core.Authentication authentication) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(queries.detail(id,employee.id(),employee.employeeNo(),has(authentication,"ROLE_SYSTEM_ADMIN"),has(authentication,"leave.decide"),has(authentication,"leave.withdraw")));
    }

    @GetMapping("/done")
    public ApiResponse<?> done(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.done(login.current(Long.parseLong(jwt.getSubject())).id(),page,size));
    }

    @PostMapping("/tasks/{taskId}/complete")
    @PreAuthorize("hasAuthority('leave.decide')")
    public ApiResponse<Void> complete(@AuthenticationPrincipal Jwt jwt, @PathVariable String taskId, @RequestBody Decision decision) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.complete(taskId,employee.id(),employee.employeeNo(),employee.name(),decision.action(),decision.comment());
        return ApiResponse.success(null);
    }

    @PostMapping("/{id}/withdraw")
    @PreAuthorize("hasAuthority('leave.withdraw')")
    public ApiResponse<Void> withdraw(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        actions.withdraw(id,employee.id(),employee.name());
        return ApiResponse.success(null);
    }

    private long draftId(String value) {
        try { return Long.parseLong(value); }
        catch (RuntimeException failure) { throw new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of("draftId","请检查字段")); }
    }
    private boolean has(org.springframework.security.core.Authentication authentication, String authority) {
        return authentication.getAuthorities().stream().anyMatch(item -> authority.equals(item.getAuthority()));
    }
}
