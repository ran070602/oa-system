package com.yuma.oa.modules.travel.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import com.yuma.oa.modules.travel.application.TravelExpenseActionService;
import com.yuma.oa.modules.travel.application.TravelExpenseAttachmentService;
import com.yuma.oa.modules.travel.domain.TravelExpenseRequest;
import java.io.IOException;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.multipart.MultipartFile;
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
    private final com.yuma.oa.modules.approval.application.ApprovalOperations operations;
    private final TravelExpenseSubmissionService submissions;
    private final TravelExpenseActionService actions;
    private final TravelExpenseQueryRepository queries;
    private final TravelExpenseAttachmentService attachments;
    /** 提交审批请求体：前端以字符串传草稿 ID，接口层校验格式后交给服务层。 */
    public record Submission(String draftId, String requestId) {}
    public record Decision(String action, String comment) {}

    /** 校验草稿 ID 后将当前员工的报销草稿提交审批。 */
    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<TravelExpenseSubmissionService.Receipt> submit(@AuthenticationPrincipal Jwt jwt, @RequestBody Submission submission) {
        return ApiResponse.success(submissions.submit(login.current(Long.parseLong(jwt.getSubject())).id(),draftId(submission.draftId()),submission.requestId()));
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<TravelExpenseSubmissionService.Receipt> submitForm(@AuthenticationPrincipal Jwt jwt,
            @RequestPart("request") TravelExpenseRequest request,
            @RequestPart(value = "files", required = false) List<MultipartFile> files) throws IOException {
        return ApiResponse.success(submissions.submitForm(login.current(Long.parseLong(jwt.getSubject())).id(),
                request, files == null ? List.of() : files, attachments));
    }

    /** 按分页条件查询当前员工的申请。 */
    @GetMapping
    public ApiResponse<?> mine(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(queries.mine(login.current(Long.parseLong(jwt.getSubject())).id(),page,size));
    }

    /** 查询当前员工有权办理的待办任务。 */
    @GetMapping("/todo")

    public ApiResponse<?> todo(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        operations.requireTodoAccess(com.yuma.oa.modules.approval.application.ApprovalBusiness.TRAVEL_EXPENSE,login.current(Long.parseLong(jwt.getSubject())).id());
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

    /** 将接口中的字符串草稿 ID 转为数据库主键。 */
    private long draftId(String value) {
        try { return Long.parseLong(value); }
        catch (RuntimeException failure) { throw new BusinessException(ErrorCode.INVALID_ARGUMENT, Map.of("draftId","请检查字段")); }
    }
    /** 检查当前认证信息是否包含所需权限点。 */
    private boolean has(org.springframework.security.core.Authentication authentication, String authority) {
        return authentication.getAuthorities().stream().anyMatch(item -> authority.equals(item.getAuthority()));
    }
}
