package com.oa.modules.system.interfaces;

import com.oa.common.api.ApiResponse;
import com.oa.modules.system.application.EmployeeLoginService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!flowable-test")
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class EmployeeLoginController {
    private final EmployeeLoginService service;
    public record Login(@NotBlank @Size(max = 80) String loginName,
                        @NotBlank @Size(max = 72) String password) {}
    public record Token(String accessToken, String tokenType, long expiresIn) {}
    public record CurrentUser(long userId, long employeeId, String employeeNo, String name,
                              String departmentCode, String departmentName, String positionName,
                              List<String> roles, List<String> permissions) {}

    @PostMapping(value = "/login", consumes = "application/json")
    public ApiResponse<Token> login(@Valid @RequestBody Login input) {
        return ApiResponse.success(new Token(service.authenticate(input.loginName(), input.password()),
                "Bearer", EmployeeLoginService.TOKEN_SECONDS));
    }

    @GetMapping("/me")
    public ApiResponse<CurrentUser> me(@AuthenticationPrincipal Jwt jwt) {
        long id = Long.parseLong(jwt.getSubject());
        var employee = service.current(id);
        return ApiResponse.success(new CurrentUser(id, employee.id(), employee.employeeNo(), employee.name(),
                employee.departmentCode(), employee.departmentName(), employee.positionName(),
                service.roles(id), service.permissions(id)));
    }
}
