package com.oa.modules.system.application;

import com.oa.modules.organization.application.EmployeeDirectory;
import com.oa.modules.system.infrastructure.LoginAccountMapper;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!flowable-test")
@RequiredArgsConstructor
public class EmployeeLoginService {
    public static final long TOKEN_SECONDS = 1800;
    private final LoginAccountMapper accounts;
    private final EmployeeDirectory employees;
    private final JwtEncoder jwtEncoder;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final String dummyHash = encoder.encode("unused login verification");

    public String authenticate(String loginName, String password) {
        var account = accounts.credentials(loginName);
        String hash = account == null ? dummyHash : account.passwordHash();
        if (password.getBytes(StandardCharsets.UTF_8).length > 72
                || !encoder.matches(password, hash) || account == null || employees.findActive(account.id()) == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().issuer("oa-system").subject(Long.toString(account.id()))
                .issuedAt(now).expiresAt(now.plusSeconds(TOKEN_SECONDS)).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    public EmployeeDirectory.Employee current(Long userId) {
        if (userId == null || !accounts.enabled(userId)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        var employee = employees.findActive(userId);
        if (employee == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return employee;
    }

    public List<String> roles(long userId) { return accounts.roles(userId); }
    public List<String> permissions(long userId) { return accounts.permissions(userId); }
}
