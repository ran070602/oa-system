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
    private final BusinessTripService trips;
    private final BusinessTripActionService actions;
    private final BusinessTripQueryRepository queries;
    public record Decision(String action, String comment) {}

    @PostMapping
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<BusinessTripService.Receipt> submit(@AuthenticationPrincipal Jwt jwt, @RequestBody BusinessTripRequest request) {
        return ApiResponse.success(trips.submit(login.current(Long.parseLong(jwt.getSubject())).id(), request));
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

    private boolean has(org.springframework.security.core.Authentication authentication, String authority) {
        return authentication.getAuthorities().stream().anyMatch(item -> authority.equals(item.getAuthority()));
    }
}
