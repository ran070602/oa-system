package com.yuma.oa.modules.system.application;

import com.yuma.oa.modules.organization.application.EmployeeDirectory;
import com.yuma.oa.modules.system.infrastructure.AuthSessionMapper;
import com.yuma.oa.modules.system.infrastructure.LoginAccountMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.List;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!flowable-test")
@RequiredArgsConstructor
public class EmployeeLoginService {
    public static final long TOKEN_SECONDS = 900;
    public static final long SESSION_SECONDS = 7 * 24 * 60 * 60;
    private final LoginAccountMapper accounts;
    private final EmployeeDirectory employees;
    private final JwtEncoder jwtEncoder;
    private final AuthSessionMapper sessions;
    private final byte[] signingKey;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder();
    private final String dummyHash = encoder.encode("unused login verification");
    private final SecureRandom random = new SecureRandom();

    public record LoginTokens(String accessToken, String refreshToken, long refreshSeconds) {}

    /** 验证密码和在职状态，并创建可撤销的登录会话。 */
    @Transactional
    public LoginTokens authenticate(String loginName, String password) {
        var account = accounts.credentials(loginName);
        String hash = account == null ? dummyHash : account.passwordHash();
        if (password.getBytes(StandardCharsets.UTF_8).length > 72
                || !encoder.matches(password, hash) || account == null || employees.findActive(account.id()) == null) {
            throw unauthorized();
        }
        if (!hash.equals(accounts.lockLoginPassword(account.id()))) throw unauthorized();
        String id = UUID.randomUUID().toString();
        String refresh = refreshToken(id);
        Instant expires = Instant.now().plusSeconds(SESSION_SECONDS);
        sessions.create(id, account.id(), digest(refresh), LocalDateTime.ofInstant(expires, ZoneOffset.UTC));
        return new LoginTokens(accessToken(account.id(), id), refresh, SESSION_SECONDS);
    }

    /** 查询当前登录员工的个人信息。 */
    public EmployeeDirectory.Profile profile(long userId) {
        var profile = employees.findActiveProfile(userId);
        if (profile == null) throw unauthorized();
        return profile;
    }

    /** 锁定账号后验证当前密码并更新凭据，撤销旧会话。 */
    @Transactional
    public void changePassword(long userId, String sessionId, String currentPassword, String newPassword,
                               String confirmPassword) {
        if (!newPassword.equals(confirmPassword) || currentPassword.equals(newPassword)
                || newPassword.codePointCount(0, newPassword.length()) < 15
                || newPassword.getBytes(StandardCharsets.UTF_8).length > 72
                || currentPassword.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        String hash = accounts.lockPasswordForChange(userId);
        if (hash == null) throw unauthorized();
        validateSession(sessionId, userId);
        if (!encoder.matches(currentPassword, hash)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        if (accounts.updatePassword(userId, encoder.encode(newPassword)) != 1) {
            throw new IllegalStateException("Password update did not affect one account");
        }
        sessions.revokeAll(userId);
    }

    /** 锁定会话并轮换刷新令牌，处理允许窗口内的重复刷新。 */
    @Transactional
    public LoginTokens refresh(String token) {
        var session = lockedSession(token);
        if (session.revokedAt() != null || !session.expiresAt().isAfter(LocalDateTime.now(ZoneOffset.UTC))) {
            throw unauthorized();
        }
        current(session.userId());
        byte[] tokenHash = digest(token);
        String replacement = nextRefreshToken(session.id(), token);
        if (MessageDigest.isEqual(session.refreshHash(), tokenHash)) {
            if (sessions.rotate(session.id(), tokenHash, digest(replacement)) != 1) throw unauthorized();
        } else if (!session.previousValid() || session.previousRefreshHash() == null
                || !MessageDigest.isEqual(session.previousRefreshHash(), tokenHash)
                || !MessageDigest.isEqual(session.refreshHash(), digest(replacement))) {
            throw unauthorized();
        }
        long remaining = Math.max(0, session.expiresAt().toEpochSecond(ZoneOffset.UTC) - Instant.now().getEpochSecond());
        return new LoginTokens(accessToken(session.userId(), session.id()), replacement, remaining);
    }

    /** 撤销刷新令牌关联的登录会话。 */
    @Transactional
    public void logout(String token) {
        var session = lockedSession(token);
        byte[] hash = digest(token);
        boolean matchesCurrent = MessageDigest.isEqual(session.refreshHash(), hash);
        boolean matchesPrevious = session.previousRefreshHash() != null
                && MessageDigest.isEqual(session.previousRefreshHash(), hash);
        if (!matchesCurrent && !matchesPrevious) throw unauthorized();
        sessions.revoke(session.id());
    }

    /** 核对会话归属、有效期和撤销状态。 */
    public void validateSession(String id, long userId) {
        if (id == null || !sessions.active(id, userId)) throw unauthorized();
        current(userId);
    }

    /** 从刷新令牌解析会话标识并锁定对应数据库记录。 */
    private AuthSessionMapper.Session lockedSession(String token) {
        if (token == null || !token.matches("[0-9a-f-]{36}\\.[A-Za-z0-9_-]{43}")) throw unauthorized();
        String id = token.substring(0, 36);
        try { UUID.fromString(id); } catch (IllegalArgumentException ex) { throw unauthorized(); }
        var session = sessions.lock(id);
        if (session == null) throw unauthorized();
        return session;
    }

    /** 为指定会话生成随机刷新令牌。 */
    private String refreshToken(String id) {
        byte[] secret = new byte[32];
        random.nextBytes(secret);
        return id + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
    }

    /** 计算数据库保存的令牌摘要。 */
    private byte[] digest(String token) {
        try { return MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8)); }
        catch (NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }

    /** 确定性地生成下一枚刷新令牌以支持短窗口内的并发重试。 */
    private String nextRefreshToken(String id, String token) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(signingKey, "HmacSHA256"));
            byte[] value = mac.doFinal(("oa-refresh-v1:" + token).getBytes(StandardCharsets.UTF_8));
            return id + "." + Base64.getUrlEncoder().withoutPadding().encodeToString(value);
        } catch (java.security.GeneralSecurityException ex) {
            throw new IllegalStateException(ex);
        }
    }

    /** 为当前会话签发短期访问令牌。 */
    private String accessToken(long userId, String sessionId) {
        Instant now = Instant.now();
        var claims = JwtClaimsSet.builder().issuer("oa-system").subject(Long.toString(userId))
                .claim("sid", sessionId).issuedAt(now).expiresAt(now.plusSeconds(TOKEN_SECONDS)).build();
        return jwtEncoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
                .getTokenValue();
    }

    /** 构造认证失败响应。 */
    private ResponseStatusException unauthorized() { return new ResponseStatusException(HttpStatus.UNAUTHORIZED); }

    /** 查询账号绑定的当前有效员工，无有效员工时拒绝请求。 */
    public EmployeeDirectory.Employee current(Long userId) {
        if (userId == null || !accounts.enabled(userId)) throw unauthorized();
        var employee = employees.findActive(userId);
        if (employee == null) throw unauthorized();
        return employee;
    }

    /** 查询账号的角色标识。 */
    public List<String> roles(long userId) { return accounts.roles(userId); }
    /** 查询账号的权限点标识。 */
    public List<String> permissions(long userId) { return accounts.permissions(userId); }
}
