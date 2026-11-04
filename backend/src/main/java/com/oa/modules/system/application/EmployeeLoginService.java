package com.oa.modules.system.application;

import com.oa.modules.organization.application.EmployeeDirectory;
import com.oa.modules.system.infrastructure.LoginAccountMapper;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!flowable-test")
@RequiredArgsConstructor
public class EmployeeLoginService {
    private final LoginAccountMapper accounts;
    private final EmployeeDirectory employees;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final String dummyHash = encoder.encode("unused login verification");

    public long authenticate(String loginName, String password) {
        var account = accounts.credentials(loginName);
        String hash = account == null ? dummyHash : account.passwordHash();
        if (password.getBytes(StandardCharsets.UTF_8).length > 72
                || !encoder.matches(password, hash) || account == null || employees.findActive(account.id()) == null) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return account.id();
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

    public void requireApprovalPermission(long userId) {
        if (!accounts.permitted(userId, "leave.decide")) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
    }
}
