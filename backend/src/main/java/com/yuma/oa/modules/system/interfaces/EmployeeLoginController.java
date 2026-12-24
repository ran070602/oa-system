package com.yuma.oa.modules.system.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.organization.application.EmployeeDirectory;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Duration;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!flowable-test")
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class EmployeeLoginController {
    private static final String REFRESH_COOKIE = "oa_refresh";
    private final EmployeeLoginService service;
    @Value("${oa.auth.cookie-secure:true}")
    private boolean cookieSecure;
    public record Login(@NotBlank @Size(max = 80) String loginName,
                        @NotBlank @Size(max = 72) String password) {}
    public record ChangePassword(@NotBlank @Size(max = 72) String currentPassword,
                                 @NotBlank @Size(max = 72) String newPassword,
                                 @NotBlank @Size(max = 72) String confirmPassword) {}
    public record Token(String accessToken, String tokenType, long expiresIn) {}
    public record CurrentUser(long userId, long employeeId, String employeeNo, String name,
                              String departmentCode, String departmentName, String positionName,
                              List<String> roles, List<String> permissions) {}

    /** 校验账号凭据并写入刷新令牌 Cookie。 */
    @PostMapping(value = "/login", consumes = "application/json")
    public ApiResponse<Token> login(@Valid @RequestBody Login input, HttpServletResponse response) {
        return issue(service.authenticate(input.loginName(), input.password()), response);
    }

    /** 从 Cookie 取刷新令牌并签发新的访问凭证。 */
    @PostMapping("/refresh")
    public ApiResponse<Token> refresh(@CookieValue(value = REFRESH_COOKIE, required = false) String refresh,
                                      HttpServletResponse response) {
        return issue(service.refresh(refresh), response);
    }

    /** 撤销登录会话并清除刷新令牌 Cookie。 */
    @PostMapping("/logout")
    public ApiResponse<Void> logout(@CookieValue(value = REFRESH_COOKIE, required = false) String refresh,
                                    HttpServletResponse response) {
        if (refresh != null) service.logout(refresh);
        setCookie(response, "", 0);
        return ApiResponse.success(null);
    }

    /** 写入刷新令牌 Cookie 并返回访问令牌。 */
    private ApiResponse<Token> issue(EmployeeLoginService.LoginTokens tokens, HttpServletResponse response) {
        setCookie(response, tokens.refreshToken(), tokens.refreshSeconds());
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.success(new Token(tokens.accessToken(), "Bearer", EmployeeLoginService.TOKEN_SECONDS));
    }

    /** 按当前环境和有效期写入认证接口专用 Cookie。 */
    private void setCookie(HttpServletResponse response, String value, long maxAge) {
        response.addHeader(HttpHeaders.SET_COOKIE, ResponseCookie.from(REFRESH_COOKIE, value)
                .httpOnly(true).secure(cookieSecure).sameSite("Strict").path("/api/v1/auth")
                .maxAge(Duration.ofSeconds(maxAge)).build().toString());
    }

    /** 查询当前用户的员工身份、角色和权限。 */
    @GetMapping("/me")
    public ApiResponse<CurrentUser> me(@AuthenticationPrincipal Jwt jwt) {
        long id = Long.parseLong(jwt.getSubject());
        var employee = service.current(id);
        return ApiResponse.success(new CurrentUser(id, employee.id(), employee.employeeNo(), employee.name(),
                employee.departmentCode(), employee.departmentName(), employee.positionName(),
                service.roles(id), service.permissions(id)));
    }

    /** 查询登录员工的个人资料。 */
    @GetMapping("/profile")
    public ApiResponse<EmployeeDirectory.Profile> profile(@AuthenticationPrincipal Jwt jwt, HttpServletResponse response) {
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.success(service.profile(Long.parseLong(jwt.getSubject())));
    }

    /** 验证当前密码后修改登录凭据并更新会话状态。 */
    @PostMapping(value = "/password", consumes = "application/json")
    public ApiResponse<Void> changePassword(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ChangePassword input,
                                            HttpServletResponse response) {
        service.changePassword(Long.parseLong(jwt.getSubject()), jwt.getClaimAsString("sid"), input.currentPassword(),
                input.newPassword(), input.confirmPassword());
        setCookie(response, "", 0);
        response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        return ApiResponse.success(null);
    }
}
