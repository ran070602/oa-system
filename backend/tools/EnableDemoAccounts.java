import java.sql.DriverManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

/** Manually invoked after loading the synthetic fixtures. Never run at application startup. */
class EnableDemoAccounts {
    public static void main(String[] args) throws Exception {
        String url = System.getenv("DB_URL");
        if (!"jdbc:mysql://127.0.0.1:3306/oa_auth_test".equals(url)) {
            throw new IllegalArgumentException("Only the local oa_auth_test schema is allowed");
        }
        var encoder = new BCryptPasswordEncoder(12);
        try (var db = DriverManager.getConnection(url, System.getenv("DB_USERNAME"), System.getenv("DB_PASSWORD"))) {
            db.setAutoCommit(false);
            try (var update = db.prepareStatement("""
                    UPDATE sys_user SET password_hash = ?
                    WHERE login_name = ? AND password_hash = 'DEV_TEST_PLACEHOLDER_NO_LOGIN'
                    """)) {
                for (String login : new String[]{"demo.engineer", "demo.techlead"}) {
                    String variable = login.equals("demo.engineer") ? "OA_ENGINEER_PASSWORD" : "OA_LEAD_PASSWORD";
                    String secret = System.getenv(variable);
                    if (secret == null || secret.length() < 16 || secret.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
                        throw new IllegalArgumentException("Invalid local demo password for " + login);
                    }
                    update.setString(1, encoder.encode(secret));
                    update.setString(2, login);
                    if (update.executeUpdate() != 1) {
                        throw new IllegalStateException("Expected one unused demo account: " + login);
                    }
                }
                db.commit();
            } catch (Exception failure) {
                db.rollback();
                throw failure;
            }
        }
    }
}
