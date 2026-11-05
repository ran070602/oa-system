package com.oa.infrastructure.security;

import com.oa.modules.system.application.EmployeeLoginService;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.server.ResponseStatusException;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {
    @Bean
    @Profile("!flowable-test")
    byte[] signingKey(Environment environment) {
        byte[] key = Base64.getDecoder().decode(environment.getRequiredProperty("AUTH_JWT_SECRET"));
        if (key.length < 32) {
            throw new IllegalArgumentException("AUTH_JWT_SECRET must encode at least 32 random bytes");
        }
        return key;
    }

    @Bean
    @Profile("!flowable-test")
    JwtEncoder jwtEncoder(byte[] signingKey) {
        return new NimbusJwtEncoder(new ImmutableSecret<>(signingKey));
    }

    @Bean
    @Profile("!flowable-test")
    JwtDecoder jwtDecoder(byte[] signingKey) {
        var decoder = NimbusJwtDecoder.withSecretKey(new SecretKeySpec(signingKey, "HmacSHA256"))
                .macAlgorithm(MacAlgorithm.HS256).build();
        decoder.setJwtValidator(JwtValidators.createDefaultWithIssuer("oa-system"));
        return decoder;
    }

    @Bean
    @Profile("!flowable-test")
    SecurityFilterChain applicationSecurity(HttpSecurity http, JwtDecoder decoder,
                                            EmployeeLoginService service) throws Exception {
        return http.csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/v1/auth/login", "/api/v1/info", "/actuator/health").permitAll()
                        .requestMatchers("/v3/api-docs/**", "/swagger-ui/**").permitAll()
                        .anyRequest().authenticated())
                .oauth2ResourceServer(oauth -> oauth.jwt(jwt -> jwt.decoder(decoder)
                        .jwtAuthenticationConverter(token -> {
                            long userId;
                            try {
                                userId = Long.parseLong(token.getSubject());
                                service.current(userId);
                            } catch (RuntimeException failure) {
                                throw new BadCredentialsException("Invalid account", failure);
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

    @Bean
    @Profile("flowable-test")
    SecurityFilterChain sandboxSecurity(HttpSecurity http) throws Exception {
        return http.csrf(csrf -> csrf.disable())
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers("/api/dev/flowable/**", "/actuator/health",
                                "/v3/api-docs/**", "/swagger-ui/**", "/api/v1/info").permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    private void writeError(jakarta.servlet.http.HttpServletResponse response, HttpStatus status,
                            String code, String message) throws java.io.IOException {
        response.setStatus(status.value());
        response.setContentType("application/json;charset=UTF-8");
        response.getWriter().write("{\"code\":\"" + code + "\",\"message\":\"" + message
                + "\",\"data\":null,\"traceId\":\"" + org.slf4j.MDC.get("traceId") + "\"}");
    }
}
