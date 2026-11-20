package com.yuma.oa.modules.approval.infrastructure.flowable;

import com.zaxxer.hikari.HikariDataSource;
import java.net.InetAddress;
import java.net.UnknownHostException;
import org.springframework.boot.web.embedded.tomcat.TomcatServletWebServerFactory;
import org.springframework.boot.web.server.WebServerFactoryCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;

@Configuration
@Profile("flowable-test")
public class SandboxConfiguration {
    static final String TEST_URL = "jdbc:mysql://127.0.0.1:3306/oa_flowable_test";

    /** 配置仅指向隔离流程测试库的数据源。 */
    @Bean
    HikariDataSource dataSource(Environment env) {
        if (!TEST_URL.equals(env.getRequiredProperty("FLOWABLE_TEST_DB_URL"))) {
            throw new IllegalArgumentException("FLOWABLE_TEST_DB_URL must identify the local oa_flowable_test sandbox");
        }
        var pool = new HikariDataSource();
        pool.setJdbcUrl(TEST_URL);
        // Scope JDBC metadata lookups to this catalog during Flowable schema detection.
        pool.addDataSourceProperty("nullDatabaseMeansCurrent", "true");
        pool.setUsername(env.getRequiredProperty("FLOWABLE_TEST_DB_USERNAME"));
        pool.setPassword(env.getRequiredProperty("FLOWABLE_TEST_DB_PASSWORD"));
        return pool;
    }

    /** 限制技术验证服务仅监听本机回环地址。 */
    @Bean
    @Order(Ordered.LOWEST_PRECEDENCE)
    WebServerFactoryCustomizer<TomcatServletWebServerFactory> loopbackOnly() throws UnknownHostException {
        var loopback = InetAddress.getByName("127.0.0.1");
        return factory -> factory.setAddress(loopback);
    }
}
