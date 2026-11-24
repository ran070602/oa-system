package com.yuma.oa.modules.expense.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.approval.application.*;
import com.yuma.oa.modules.expense.application.ExpenseService;
import com.yuma.oa.modules.expense.domain.ExpenseRequest;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/expense-applications")
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class ExpenseController {
    private final ExpenseService expenses;
    private final ApprovalOperations operations;
    private final EmployeeLoginService login;
    public record Decision(String action,String comment) {}
    @PostMapping @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<?> submit(@AuthenticationPrincipal Jwt jwt,@RequestBody ExpenseRequest request){return ApiResponse.success(expenses.submit(actor(jwt),request));}
    @PostMapping("/preview") @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<?> preview(@AuthenticationPrincipal Jwt jwt,@RequestBody ExpenseRequest request){return ApiResponse.success(java.util.Map.of("estimatedNodes",expenses.preview(actor(jwt),request)));}
    @GetMapping
    public ApiResponse<?> mine(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="1") long page,@RequestParam(defaultValue="20") int size){return ApiResponse.success(expenses.mine(actor(jwt),page,size));}
    @GetMapping("/todo")
    public ApiResponse<?> todo(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="1") long page,@RequestParam(defaultValue="20") int size){return ApiResponse.success(expenses.todo(actor(jwt),page,size));}
    @GetMapping("/done")
    public ApiResponse<?> done(@AuthenticationPrincipal Jwt jwt,@RequestParam(defaultValue="1") long page,@RequestParam(defaultValue="20") int size){return ApiResponse.success(expenses.done(actor(jwt),page,size));}
    @GetMapping("/{id}")
    public ApiResponse<?> detail(@AuthenticationPrincipal Jwt jwt,@PathVariable long id,Authentication auth){
        var employee=login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(expenses.detail(id,employee.id(),employee.employeeNo(),has(auth,"ROLE_SYSTEM_ADMIN"),has(auth,"leave.withdraw")));
    }
    @PostMapping("/tasks/{taskId}/complete")
    public ApiResponse<Void> complete(@AuthenticationPrincipal Jwt jwt,@PathVariable String taskId,@RequestBody Decision request){
        var employee=login.current(Long.parseLong(jwt.getSubject()));
        operations.complete(ApprovalBusiness.EXPENSE,taskId,employee.id(),employee.employeeNo(),employee.name(),request.action(),request.comment());return ApiResponse.success(null);
    }
    @PostMapping("/{id}/withdraw") @PreAuthorize("hasAuthority('leave.withdraw')")
    public ApiResponse<Void> withdraw(@AuthenticationPrincipal Jwt jwt,@PathVariable long id){operations.withdraw(ApprovalBusiness.EXPENSE,id,actor(jwt));return ApiResponse.success(null);}
    private long actor(Jwt jwt){return login.current(Long.parseLong(jwt.getSubject())).id();}
    private boolean has(Authentication auth,String permission){return auth.getAuthorities().stream().anyMatch(a->permission.equals(a.getAuthority()));}
}
