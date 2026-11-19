package com.yuma.oa;

import com.yuma.oa.modules.system.infrastructure.AuthSessionMapper;
import java.sql.DriverManager;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;
import org.apache.ibatis.mapping.Environment;
import org.apache.ibatis.session.Configuration;
import org.apache.ibatis.session.SqlSessionFactoryBuilder;
import org.apache.ibatis.transaction.jdbc.JdbcTransactionFactory;
import org.apache.ibatis.datasource.unpooled.UnpooledDataSource;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import static org.assertj.core.api.Assertions.assertThat;

@EnabledIfEnvironmentVariable(named = "OA_AUTH_IT", matches = "1")
class AuthSessionDatabaseTest {
    @Test void sessionMapperPersistsRotatesAndRevokesInsideRollbackOnlyTransaction() throws Exception {
        String url = "jdbc:mysql://127.0.0.1:3306/oa_auth_test";
        String username = System.getenv("OA_AUTH_IT_USERNAME");
        String password = System.getenv("OA_AUTH_IT_PASSWORD");
        if (username == null || password == null) throw new IllegalStateException("Isolated test credentials are required");
        var dataSource = new UnpooledDataSource("com.mysql.cj.jdbc.Driver", url, username, password);
        var config = new Configuration(new Environment("oa-auth-isolated", new JdbcTransactionFactory(), dataSource));
        config.addMapper(AuthSessionMapper.class);
        var factory = new SqlSessionFactoryBuilder().build(config);
        try (var connection = DriverManager.getConnection(url, username, password)) {
            connection.setAutoCommit(false);
            try {
                try (var statement = connection.createStatement(); var result = statement.executeQuery("SELECT DATABASE()")) {
                    assertThat(result.next()).isTrue();
                    assertThat(result.getString(1)).isEqualTo("oa_auth_test");
                }
                long userId;
                try (var statement = connection.createStatement(); var result = statement.executeQuery("SELECT id FROM sys_user ORDER BY id LIMIT 1")) {
                    assertThat(result.next()).isTrue();
                    userId = result.getLong(1);
                }
                try (var session = factory.openSession(connection)) {
                    var mapper = session.getMapper(AuthSessionMapper.class);
                    String id = UUID.randomUUID().toString();
                    byte[] oldHash = new byte[32];
                    byte[] newHash = new byte[32];
                    newHash[0] = 42;
                    assertThat(mapper.create(id, userId, oldHash, LocalDateTime.now(ZoneOffset.UTC).plusDays(7))).isEqualTo(1);
                    assertThat(mapper.active(id, userId)).isTrue();
                    assertThat(mapper.lock(id).refreshHash()).isEqualTo(oldHash);
                    assertThat(mapper.rotate(id, oldHash, newHash)).isEqualTo(1);
                    assertThat(mapper.rotate(id, oldHash, newHash)).isZero();
                    assertThat(mapper.lock(id).previousRefreshHash()).isEqualTo(oldHash);
                    assertThat(mapper.lock(id).previousValid()).isTrue();
                    try (var statement = connection.prepareStatement(
                            "UPDATE sys_auth_session SET rotated_at = UTC_TIMESTAMP(3) - INTERVAL 16 SECOND WHERE id = ?")) {
                        statement.setString(1, id);
                        assertThat(statement.executeUpdate()).isEqualTo(1);
                    }
                    session.clearCache();
                    assertThat(mapper.lock(id).previousValid()).isFalse();
                    assertThat(mapper.revoke(id)).isEqualTo(1);
                    assertThat(mapper.active(id, userId)).isFalse();
                    assertThat(mapper.rotate(id, newHash, oldHash)).isZero();
                    session.rollback(true);
                }
            } finally {
                if (!connection.isClosed()) connection.rollback();
            }
        }
    }
}
