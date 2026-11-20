package com.yuma.oa.infrastructure.security;

import com.yuma.oa.modules.system.application.EmployeeLoginService;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Set;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.server.ResponseStatusException;
import org.slf4j.LoggerFactory;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {
    /** 读取并验证 JWT 的 HMAC 签名密钥。 */
    @Bean
    @Profile("!flowable-test")
    byte[] signingKey(Environment environment) {
        byte[] key = Base64.getDecoder().decode(environment.getRequiredProperty("AUTH_JWT_SECRET"));
        if (key.length < 32) throw new IllegalArgumentException("AUTH_JWT_SECRET must encode at least 32 random bytes");
        return key;
    }

    /** 使用系统签名密钥创建访问令牌编码器。 */
    @Bean @Profile("!flowable-test")
    JwtEncoder jwtEncoder(byte[] signingKey) { return new NimbusJwtEncoder(new ImmutableSecret<>(signingKey)); }

    /** 创建访问令牌解码器并校验令牌类型和有效期。 */
    @Bean @Profile("!flowable-test")
    JwtDecoder jwtDecoder(byte[] signingKey) {
        var decoder = NimbusJwtDecoder.withSecretKey(new SecretKeySpec(signingKey, "HmacSHA256"))
                .macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                new JwtTimestampValidator(Duration.ZERO), new JwtIssuerValidator("oa-system")));
        return decoder;
    }

    /** 配置正式接口的 Bearer 认证、跨域策略和访问规则。 */
    @Bean @Profile("!flowable-test")
    SecurityFilterChain applicationSecurity(HttpSecurity http, JwtDecoder decoder,
            EmployeeLoginService service, Environment environment, @Value("${oa.auth.web-origin}") String webOrigin) throws Exception {
        URI origin = URI.create(webOrigin);
        if (!("https".equals(origin.getScheme()) || "http".equals(origin.getScheme()))
                || origin.getHost() == null || origin.getUserInfo() != null || origin.getQuery() != null
                || origin.getFragment() != null || (origin.getPath() != null && !origin.getPath().isEmpty())) {
            throw new IllegalArgumentException("oa.auth.web-origin must be an exact origin");
        }
        var authPaths = Set.of("/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/logout");
        boolean localDocumentation = environment.acceptsProfiles(Profiles.of("local"));
        var boundaryFilter = new OncePerRequestFilter() {
            /** 在 Bearer 认证前校验来自浏览器的刷新和退出请求来源。 */
            @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                                       FilterChain chain) throws ServletException, IOException {
                if ("POST".equals(request.getMethod()) && authPaths.contains(request.getRequestURI())
                        && (!(webOrigin.equals(request.getHeader("Origin"))
                            || (localDocumentation && "http://127.0.0.1:8080".equals(request.getHeader("Origin"))))
                            || !"1".equals(request.getHeader("X-OA-CSRF")))) {
                    writeError(response, HttpStatus.FORBIDDEN, "FORBIDDEN", "无权操作");
                    return;
                }
                try { chain.doFilter(request, response); }
                catch (DataAccessException failure) {
                    if (response.isCommitted()) throw failure;
                    LoggerFactory.getLogger(SecurityConfig.class).error("Authentication database lookup failed", failure);
                    writeError(response, HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "服务暂时不可用");
                }
            }
        };
        var bearerResolver = new DefaultBearerTokenResolver();
        return http.csrf(csrf -> csrf.disable())
                .addFilterBefore(boundaryFilter, SecurityContextHolderFilter.class)
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/doc.html", "/springdoc-plus-ui/**", "/springdoc-plus-gateway/**")
                        .access((authentication, context) -> new AuthorizationDecision(environment.acceptsProfiles(Profiles.of("local"))))
                        .requestMatchers("/api/v1/auth/login", "/api/v1/auth/refresh", "/api/v1/auth/logout", "/api/v1/info", "/actuator/health").permitAll()
                        .requestMatchers(org.springframework.http.HttpMethod.GET, "/api/v1/im/ws").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**").permitAll()
                        .anyRequest().authenticated())
                .oauth2ResourceServer(oauth -> oauth.bearerTokenResolver(request ->
                        "POST".equals(request.getMethod()) && authPaths.contains(request.getRequestURI())
                                ? null : bearerResolver.resolve(request)).jwt(jwt -> jwt.decoder(decoder)
                        .jwtAuthenticationConverter(token -> {
                            long userId;
                            try { userId = Long.parseLong(token.getSubject()); }
                            catch (NumberFormatException failure) { throw new BadCredentialsException("Invalid subject", failure); }
                            if (token.getExpiresAt() == null) throw new BadCredentialsException("Missing expiration");
                            try { service.validateSession(token.getClaimAsString("sid"), userId); }
                            catch (ResponseStatusException failure) {
                                if (failure.getStatusCode().value() == 401) throw new BadCredentialsException("Invalid account", failure);
                                throw failure;
                            }
                            var authorities = new ArrayList<SimpleGrantedAuthority>();
                            service.roles(userId).forEach(role -> authorities.add(new SimpleGrantedAuthority("ROLE_" + role)));
                            service.permissions(userId).forEach(permission -> authorities.add(new SimpleGrantedAuthority(permission)));
                            return new JwtAuthenticationToken(token, authorities);
                        })))
                .exceptionHandling(errors -> errors.authenticationEntryPoint((request, response, failure) ->
                        writeError(response, HttpStatus.UNAUTHORIZED, "UNAUTHENTICATED", "需要登录"))
                        .accessDeniedHandler((request, response, failure) ->
                        writeError(response, HttpStatus.FORBIDDEN, "FORBIDDEN", "无权操作")))
                .build();
    }

    /** 为流程沙箱配置独立的接口访问范围。 */
    @Bean @Profile("flowable-test")
    SecurityFilterChain sandboxSecurity(HttpSecurity http) throws Exception {
        return http.csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth.requestMatchers("/api/dev/flowable/**", "/actuator/health",
                        "/v3/api-docs/**", "/swagger-ui/**", "/api/v1/info").permitAll().anyRequest().denyAll())
                .build();
    }

    /** 为安全过滤链直接写出统一格式的错误响应。 */
    private void writeError(HttpServletResponse response, HttpStatus status, String code, String message) throws IOException {
        response.setStatus(status.value());
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"code\":\"" + code + "\",\"message\":\"" + message
                + "\",\"data\":null,\"traceId\":\"" + org.slf4j.MDC.get("traceId") + "\"}");
    }
}
