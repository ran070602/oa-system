package com.yuma.oa;

import com.yuma.oa.modules.organization.application.EmployeeDirectory;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import com.yuma.oa.modules.system.infrastructure.AuthSessionMapper;
import com.yuma.oa.modules.system.infrastructure.LoginAccountMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.server.ResponseStatusException;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class AuthSessionServiceTest {
    LoginAccountMapper accounts = mock(LoginAccountMapper.class);
    EmployeeDirectory employees = mock(EmployeeDirectory.class);
    AuthSessionMapper sessions = mock(AuthSessionMapper.class);
    JwtEncoder encoder = mock(JwtEncoder.class);
    EmployeeLoginService service = new EmployeeLoginService(accounts, employees, encoder, sessions, new byte[32]);

    @BeforeEach void setUp() {
        Jwt jwt = mock(Jwt.class);
        when(jwt.getTokenValue()).thenReturn("access");
        when(encoder.encode(any(JwtEncoderParameters.class))).thenReturn(jwt);
        when(accounts.enabled(3)).thenReturn(true);
        when(employees.findActive(3)).thenReturn(new EmployeeDirectory.Employee(3, "E003", "Employee", "TECH", "Tech", "Staff"));
    }

    @Test void loginCreatesDistinctSessions() {
        String hash = new BCryptPasswordEncoder().encode("password");
        when(accounts.credentials("user")).thenReturn(new LoginAccountMapper.Credentials(3, hash));
        when(accounts.lockLoginPassword(3)).thenReturn(hash);
        var first = service.authenticate("user", "password");
        var second = service.authenticate("user", "password");
        assertThat(first.refreshToken()).isNotEqualTo(second.refreshToken());
        verify(sessions, times(2)).create(anyString(), eq(3L), any(byte[].class), any());
        assertThat(first.refreshSeconds()).isEqualTo(604800);
    }

    @Test void loginCannotCreateSessionWithHashReplacedDuringVerification() {
        String hash = new BCryptPasswordEncoder().encode("password");
        when(accounts.credentials("user")).thenReturn(new LoginAccountMapper.Credentials(3, hash));
        when(accounts.lockLoginPassword(3)).thenReturn("changed hash");

        assertThatThrownBy(() -> service.authenticate("user", "password"))
                .isInstanceOfSatisfying(ResponseStatusException.class, failure ->
                        assertThat(failure.getStatusCode().value()).isEqualTo(401));
        verifyNoInteractions(sessions);
    }

    @Test void passwordChangeRejectsIncorrectCurrentPasswordWithoutRevokingSessions() {
        when(accounts.lockPasswordForChange(3)).thenReturn(new BCryptPasswordEncoder().encode("current password"));
        when(sessions.active("current-session", 3)).thenReturn(true);

        assertThatThrownBy(() -> service.changePassword(3, "current-session", "incorrect password",
                "replacement password", "replacement password"))
                .isInstanceOfSatisfying(ResponseStatusException.class, failure ->
                        assertThat(failure.getStatusCode().value()).isEqualTo(403));
        verify(accounts, never()).updatePassword(anyLong(), anyString());
        verify(sessions, never()).revokeAll(anyLong());
    }

    @Test void refreshRotatesAndRejectsStaleOrRevokedTokens() throws Exception {
        String id = UUID.randomUUID().toString();
        String refresh = id + "." + "A".repeat(43);
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(refresh.getBytes(StandardCharsets.UTF_8));
        var expires = LocalDateTime.now(ZoneOffset.UTC).plusDays(6);
        when(sessions.lock(id)).thenReturn(new AuthSessionMapper.Session(id, 3, hash, null, false, expires, null));
        when(sessions.rotate(eq(id), any(byte[].class), any(byte[].class))).thenReturn(1);
        var rotated = service.refresh(refresh);
        assertThat(rotated.refreshToken()).isNotEqualTo(refresh);
        assertThat(rotated.refreshSeconds()).isBetween(1L, 6 * 24 * 3600L);
        verify(sessions).rotate(eq(id), any(byte[].class), any(byte[].class));
        byte[] rotatedHash = MessageDigest.getInstance("SHA-256").digest(rotated.refreshToken().getBytes(StandardCharsets.UTF_8));
        when(sessions.lock(id)).thenReturn(new AuthSessionMapper.Session(id, 3, rotatedHash, hash, true, expires, null));
        assertThat(service.refresh(refresh).refreshToken()).isEqualTo(rotated.refreshToken());
        when(sessions.lock(id)).thenReturn(new AuthSessionMapper.Session(id, 3, rotatedHash, hash, false, expires, null));
        assertThatThrownBy(() -> service.refresh(refresh)).isInstanceOf(ResponseStatusException.class);
        when(sessions.lock(id)).thenReturn(new AuthSessionMapper.Session(id, 3, hash, null, false, expires, LocalDateTime.now(ZoneOffset.UTC)));
        assertThatThrownBy(() -> service.refresh(refresh)).isInstanceOf(ResponseStatusException.class);
    }

    @Test void logoutRejectsOtherSecretAndRevokesOnlyMatchingSession() throws Exception {
        String id = UUID.randomUUID().toString();
        String refresh = id + "." + "A".repeat(43);
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(refresh.getBytes(StandardCharsets.UTF_8));
        when(sessions.lock(id)).thenReturn(new AuthSessionMapper.Session(id, 3, hash, null, false, LocalDateTime.now(ZoneOffset.UTC).plusDays(1), null));
        assertThatThrownBy(() -> service.logout(id + "." + "B".repeat(43))).isInstanceOf(ResponseStatusException.class);
        verify(sessions, never()).revoke(anyString());
        service.logout(refresh);
        verify(sessions).revoke(id);
    }

    @Test void disabledOrDepartedEmployeesCannotRefresh() throws Exception {
        String id = UUID.randomUUID().toString();
        String refresh = id + "." + "A".repeat(43);
        byte[] hash = MessageDigest.getInstance("SHA-256").digest(refresh.getBytes(StandardCharsets.UTF_8));
        when(sessions.lock(id)).thenReturn(new AuthSessionMapper.Session(id, 3, hash, null, false, LocalDateTime.now(ZoneOffset.UTC).plusDays(1), null));
        when(accounts.enabled(3)).thenReturn(false);
        assertThatThrownBy(() -> service.refresh(refresh)).isInstanceOf(ResponseStatusException.class);
        when(accounts.enabled(3)).thenReturn(true);
        when(employees.findActive(3)).thenReturn(null);
        assertThatThrownBy(() -> service.refresh(refresh)).isInstanceOf(ResponseStatusException.class);
        verify(sessions, never()).rotate(anyString(), any(byte[].class), any(byte[].class));
    }
}
