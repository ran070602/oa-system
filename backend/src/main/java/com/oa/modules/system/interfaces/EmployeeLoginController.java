package com.oa.modules.system.interfaces;

import com.oa.common.api.ApiResponse;
import com.oa.modules.organization.application.EmployeeDirectory.Employee;
import com.oa.modules.system.application.EmployeeLoginService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!flowable-test")
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class EmployeeLoginController {
    private static final String USER_ID = "oa.authenticatedUserId";
    private final EmployeeLoginService service;

    public record Login(@NotBlank @Size(max = 80) String loginName,
                        @NotBlank @Size(max = 72) String password) {}

    @PostMapping(value = "/auth/login", consumes = "application/json")
    public ApiResponse<Void> login(@Valid @RequestBody Login login, HttpServletRequest request) {
        long userId = service.authenticate(login.loginName(), login.password());
        var previous = request.getSession(false);
        if (previous != null) {
            previous.invalidate();
        }
        request.getSession().setAttribute(USER_ID, userId);
        return ApiResponse.success(null);
    }

    @GetMapping("/employees/me")
    public ApiResponse<Employee> me(HttpServletRequest request) {
        return ApiResponse.success(service.current(userId(request)));
    }

    @GetMapping("/auth/approval-access")
    public ApiResponse<String> approvalAccess(HttpServletRequest request) {
        Long id = userId(request);
        service.current(id);
        service.requireApprovalPermission(id);
        return ApiResponse.success("leave.decide");
    }

    private Long userId(HttpServletRequest request) {
        var session = request.getSession(false);
        return session == null ? null : (Long) session.getAttribute(USER_ID);
    }
}
