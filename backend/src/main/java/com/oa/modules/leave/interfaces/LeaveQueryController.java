package com.oa.modules.leave.interfaces;

import com.oa.common.api.ApiResponse;
import com.oa.common.api.PageResult;
import com.oa.modules.leave.infrastructure.LeaveQueryRepository;
import com.oa.modules.system.application.EmployeeLoginService;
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
@Profile("leave & !flowable-test")
@RequiredArgsConstructor
public class LeaveQueryController {
    private final LeaveQueryRepository queries;
    private final EmployeeLoginService login;

    @GetMapping("/leave-applications")
    public ApiResponse<PageResult<LeaveQueryRepository.Summary>> mine(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue="1") long page, @RequestParam(defaultValue="20") int size) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(queries.mine(employee.id(), page, size));
    }

    @GetMapping("/approval-tasks")
    @PreAuthorize("hasAuthority('leave.decide')")
    public ApiResponse<PageResult<LeaveQueryRepository.Summary>> todo(@AuthenticationPrincipal Jwt jwt,
            @RequestParam String scope, @RequestParam(defaultValue="1") long page,
            @RequestParam(defaultValue="20") int size) {
        if (!"todo".equals(scope)) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(queries.todo(employee.employeeNo(), page, size));
    }
}
