package com.yuma.oa.modules.im;

import static org.assertj.core.api.Assertions.*;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.WebSocket;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import com.yuma.oa.modules.system.infrastructure.AuthSessionMapper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("auth-only")
@EnabledIfEnvironmentVariable(named = "OA_IM_IT", matches = "1")
class ImDatabaseIT {
    private static final String ORIGIN = "http://localhost:5173";
    @Autowired ImService im;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthSessionMapper sessions;
    @Autowired JwtEncoder encoder;
    @Autowired org.springframework.context.ApplicationEventPublisher events;
    @Autowired org.springframework.transaction.PlatformTransactionManager transactions;
    @LocalServerPort int port;

    @DynamicPropertySource
    static void config(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", () -> "jdbc:mysql://127.0.0.1:" + Integer.getInteger("oa.it.mysql.port", 3306) + "/oa_auth_test");
        properties.add("spring.datasource.username", () -> System.getenv("OA_AUTH_IT_USERNAME"));
        properties.add("spring.datasource.password", () -> System.getenv("OA_AUTH_IT_PASSWORD"));
        properties.add("AUTH_JWT_SECRET", () -> Base64.getEncoder().encodeToString(new byte[32]));
        properties.add("oa.auth.web-origin", () -> ORIGIN);
    }

    @Test
    @Transactional
    void directMessageRetryReadRecallAndAccess() {
        long id = Long.parseLong(im.openDirect(3, 2));
        assertThat(im.openDirect(2, 3)).isEqualTo(Long.toString(id));
        long unread = im.unread(2);
        String key = UUID.randomUUID().toString();
        var first = im.send(3, id, key, "测试消息");
        assertThat(im.send(3, id, key, "测试消息").id()).isEqualTo(first.id());
        assertThatThrownBy(() -> im.send(3, id, key, "不同内容")).isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("409");
        assertThat(im.unread(2)).isEqualTo(unread + 1);
        var conversations = im.conversations(2, 1, 100);
        assertThat(conversations.total()).isPositive();
        assertThat(conversations.records()).anySatisfy(conversation -> {
            assertThat(conversation.id()).isEqualTo(Long.toString(id));
            assertThat(conversation.peerId()).isEqualTo("3");
            assertThat(conversation.lastSequence()).isEqualTo(first.sequence());
            assertThat(conversation.lastContent()).isEqualTo("测试消息");
        });
        assertThat(im.messages(2, id, null, null, 1)).extracting(ImService.Message::id).containsExactly(first.id());
        assertThatThrownBy(() -> im.messages(1, id, null, null, 5)).hasMessageContaining("404");
        assertThatThrownBy(() -> im.recall(2, Long.parseLong(first.id()))).hasMessageContaining("404");

        long sequence = Long.parseLong(first.sequence());
        im.read(2, id, sequence);
        im.read(2, id, sequence - 1);
        assertThat(im.messages(3, id, null, sequence - 1, 5).getFirst().readByPeer()).isTrue();
        var second = im.send(3, id, UUID.randomUUID().toString(), "撤回消息");
        im.recall(3, Long.parseLong(second.id()));
        im.recall(3, Long.parseLong(second.id()));
        assertThat(im.unread(2)).isZero();
        assertThat(im.messages(2, id, null, sequence, 5).getFirst().content()).isNull();

        jdbc.update("UPDATE im_message SET sent_at=TIMESTAMPADD(SECOND,-121,CURRENT_TIMESTAMP(3)) WHERE id=?", first.id());
        assertThatThrownBy(() -> im.recall(3, Long.parseLong(first.id()))).hasMessageContaining("409");
    }

    @Test
    void realSocketAuthenticatesAndClosesWhenSessionRevoked() throws Exception {
        long user = jdbc.queryForObject("SELECT user_id FROM org_employee WHERE id=3", Long.class);
        String sid = UUID.randomUUID().toString();
        var now = Instant.now();
        sessions.create(sid, user, new byte[32], LocalDateTime.ofInstant(now.plusSeconds(60), ZoneOffset.UTC));
        var claims = JwtClaimsSet.builder().issuer("oa-system").subject(Long.toString(user))
                .claim("sid", sid).issuedAt(now).expiresAt(now.plusSeconds(60)).build();
        var header = JwsHeader.with(MacAlgorithm.HS256).build();
        var token = encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
        var notifications = new LinkedBlockingQueue<String>();
        try (var client = HttpClient.newHttpClient()) {
            var ws = client.newWebSocketBuilder().header("Origin", ORIGIN)
                    .buildAsync(URI.create("ws://localhost:" + port + "/api/v1/im/ws"), new WebSocket.Listener() {
                        @Override
                        public java.util.concurrent.CompletionStage<?> onText(WebSocket socket, CharSequence text, boolean last) {
                            notifications.add(text.toString());
                            return WebSocket.Listener.super.onText(socket, text, last);
                        }
                        @Override
                        public java.util.concurrent.CompletionStage<?> onClose(WebSocket socket, int status, String reason) {
                            notifications.add(Integer.toString(status));
                            return null;
                        }
                    }).get(10, TimeUnit.SECONDS);
            try {
                ws.sendText(token, true).get(5, TimeUnit.SECONDS);
                assertThat(notifications.poll(5, TimeUnit.SECONDS)).isEqualTo("{\"type\":\"READY\"}");
                var url = URI.create("http://localhost:" + port + "/api/v1/im/unread");
                assertThat(client.send(HttpRequest.newBuilder(url).build(), HttpResponse.BodyHandlers.discarding())
                        .statusCode()).isEqualTo(401);
                var request = HttpRequest.newBuilder(url).header("Authorization", "Bearer " + token).build();
                assertThat(client.send(request, HttpResponse.BodyHandlers.discarding()).statusCode()).isEqualTo(200);
                new org.springframework.transaction.support.TransactionTemplate(transactions)
                        .executeWithoutResult(status -> events.publishEvent(new ImService.Changed(java.util.List.of(3L))));
                assertThat(notifications.poll(5, TimeUnit.SECONDS)).isEqualTo("{\"type\":\"CHANGED\"}");
                sessions.revoke(sid);
                assertThat(notifications.poll(9, TimeUnit.SECONDS)).isEqualTo("1008");
            } finally {
                ws.abort();
            }
        } finally {
            jdbc.update("DELETE FROM sys_auth_session WHERE id=?", sid);
        }
    }
}
