package com.yuma.oa.modules.im;

import com.yuma.oa.modules.system.application.EmployeeLoginService;
import jakarta.websocket.CloseReason;
import jakarta.websocket.Endpoint;
import jakarta.websocket.EndpointConfig;
import jakarta.websocket.Session;
import jakarta.websocket.server.ServerContainer;
import jakarta.websocket.server.ServerEndpointConfig;
import java.io.IOException;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.context.ServletWebServerInitializedEvent;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.transaction.event.TransactionalEventListener;

@Configuration
@Profile("!flowable-test")
@EnableScheduling
@RequiredArgsConstructor
public class ImSocketConfiguration {
    private final JwtDecoder decoder;
    private final EmployeeLoginService login;
    private final ConcurrentHashMap<Session, Client> clients = new ConcurrentHashMap<>();

    private record Client(long user, long employee, String sid, Instant expiresAt) {}

    @Value("${oa.auth.web-origin}")
    private String webOrigin;

    /** 注册 IM WebSocket 端点并配置来源校验。 */
    @EventListener
    public void register(ServletWebServerInitializedEvent event) throws jakarta.websocket.DeploymentException {
        var container = (ServerContainer) event.getApplicationContext().getServletContext()
                .getAttribute(ServerContainer.class.getName());
        if (container == null) throw new IllegalStateException("IM requires a WebSocket container");
        container.addEndpoint(ServerEndpointConfig.Builder.create(ImEndpoint.class, "/api/v1/im/ws")
                .configurator(new ServerEndpointConfig.Configurator() {
                    /** 验证握手来源与配置的 Web 来源一致。 */
                    @Override
                    public boolean checkOrigin(String originHeaderValue) {
                        return webOrigin.equals(originHeaderValue);
                    }

                    /** 为容器提供由当前配置管理的 IM 端点实例。 */
                    @Override
                    public <T> T getEndpointInstance(Class<T> endpointClass) {
                        return endpointClass.cast(new ImEndpoint());
                    }
                }).build());
    }

    public final class ImEndpoint extends Endpoint {
        /** 等待客户端发送访问令牌以建立 IM 会话。 */
        @Override
        public void onOpen(Session session, EndpointConfig config) {
            session.setMaxTextMessageBufferSize(4096);
            session.setMaxIdleTimeout(5000);
            session.getAsyncRemote().setSendTimeout(3000);
            session.addMessageHandler(String.class, token -> authenticate(session, token));
        }

        /** 清除已关闭连接对应的认证状态。 */
        @Override
        public void onClose(Session session, CloseReason reason) {
            clients.remove(session);
        }

        /** 清理异常连接并关闭会话。 */
        @Override
        public void onError(Session session, Throwable error) {
            disconnect(session);
        }
    }

    /** 核对访问令牌、会话和员工身份后登记连接。 */
    private void authenticate(Session session, String token) {
        if (clients.containsKey(session)) {
            disconnect(session);
            return;
        }
        try {
            var jwt = decoder.decode(token);
            long user = Long.parseLong(jwt.getSubject());
            String sid = jwt.getClaimAsString("sid");
            Instant expiration = jwt.getExpiresAt();
            if (expiration == null || !expiration.isAfter(Instant.now())) {
                disconnect(session);
                return;
            }
            login.validateSession(sid, user);
            var client = new Client(user, login.current(user).id(), sid, expiration);
            session.setMaxIdleTimeout(0);
            // Enqueue READY before publishing the connection to the event listener.
            send(session, "{\"type\":\"READY\"}");
            clients.put(session, client);
            if (!session.isOpen()) clients.remove(session, client);
        } catch (RuntimeException failure) {
            disconnect(session);
        }
    }

    /** 事务提交后向受影响员工的有效连接发送更新提示。 */
    @TransactionalEventListener
    public void changed(ImService.Changed event) {
        clients.forEach((session, client) -> {
            if (event.employees().contains(client.employee()) && valid(session, client)) {
                send(session, "{\"type\":\"CHANGED\"}");
            }
        });
    }

    /** 定期关闭令牌或登录会话已失效的连接。 */
    @Scheduled(fixedDelay = 5000)
    public void closeInvalidSessions() {
        clients.forEach(this::valid);
    }

    /** 检查连接仍开启且关联的访问令牌和登录会话有效。 */
    private boolean valid(Session session, Client client) {
        try {
            if (session.isOpen() && client.expiresAt().isAfter(Instant.now())) {
                login.validateSession(client.sid(), client.user());
                if (login.current(client.user()).id() == client.employee()) return true;
            }
        } catch (RuntimeException failure) {
            // Fail closed. The browser can reconnect after HTTP session recovery.
        }
        disconnect(session);
        return false;
    }

    /** 经 WebSocket 向指定会话异步发送提示。 */
    private void send(Session session, String text) {
        try {
            session.getAsyncRemote().sendText(text, result -> {
                if (!result.isOK()) disconnect(session);
            });
        } catch (RuntimeException failure) {
            disconnect(session);
        }
    }

    /** 注销连接并释放 WebSocket 会话。 */
    private void disconnect(Session session) {
        clients.remove(session);
        try {
            if (session.isOpen()) session.close(new CloseReason(CloseReason.CloseCodes.VIOLATED_POLICY, "Reconnect required"));
        } catch (IOException ignored) {
            // The peer or container has already dropped the transport.
        }
    }
}
