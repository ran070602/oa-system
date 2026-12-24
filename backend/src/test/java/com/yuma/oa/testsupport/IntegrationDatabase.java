package com.yuma.oa.testsupport;

import org.springframework.test.context.DynamicPropertyRegistry;

/** Build test JDBC URLs from a loopback address, a port, and a fixed schema. */
public final class IntegrationDatabase {
    public static final String SCHEMA = "oa_integration_test";

    private IntegrationDatabase() {}

    public static void configure(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", IntegrationDatabase::jdbcUrl);
        registry.add("spring.datasource.username", IntegrationDatabase::username);
        registry.add("spring.datasource.password", IntegrationDatabase::password);
    }

    public static String jdbcUrl() {
        String value = System.getProperty("oa.it.mysql.port", "33361");
        if (!value.matches("[0-9]{1,5}")) throw new IllegalArgumentException("Invalid oa.it.mysql.port");
        int port = Integer.parseInt(value);
        if (port < 1 || port > 65535) throw new IllegalArgumentException("Invalid oa.it.mysql.port");
        return "jdbc:mysql://127.0.0.1:" + port + "/" + SCHEMA;
    }

    public static String username() { return required("OA_DB_IT_USERNAME"); }
    public static String password() { return required("OA_DB_IT_PASSWORD"); }

    private static String required(String name) {
        String value = System.getenv(name);
        if (value == null || value.isBlank()) throw new IllegalStateException("Missing test database variable: " + name);
        return value;
    }
}
