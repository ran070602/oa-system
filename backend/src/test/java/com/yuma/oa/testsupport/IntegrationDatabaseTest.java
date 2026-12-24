package com.yuma.oa.testsupport;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class IntegrationDatabaseTest {
    @Test void onlyThePortCanBeOverridden() {
        String property = "oa.it.mysql.port";
        String previous = System.getProperty(property);
        try {
            System.setProperty(property, "33362");
            assertThat(IntegrationDatabase.jdbcUrl()).isEqualTo("jdbc:mysql://127.0.0.1:33362/oa_integration_test");

            System.setProperty(property, "3306/oa_auth_test");
            assertThatIllegalArgumentException().isThrownBy(IntegrationDatabase::jdbcUrl);

            System.setProperty(property, "65536");
            assertThatIllegalArgumentException().isThrownBy(IntegrationDatabase::jdbcUrl);
        } finally {
            if (previous == null) System.clearProperty(property);
            else System.setProperty(property, previous);
        }
    }
}
