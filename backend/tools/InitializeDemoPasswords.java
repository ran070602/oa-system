import java.sql.DriverManager;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;

/** Run manually against a local sandbox after the 15-person seed. */
class InitializeDemoPasswords {
    public static void main(String[] args) throws Exception {
        String url = System.getenv("DB_URL");
        if (!"jdbc:mysql://127.0.0.1:3306/oa_auth_test".equals(url)
                && !"jdbc:mysql://127.0.0.1:3306/oa_demo".equals(url)) {
            throw new IllegalArgumentException("Only local OA demo schemas are allowed");
        }
        boolean reset = args.length == 1 && "--reset".equals(args[0]);
        var encoder = new BCryptPasswordEncoder(12);
        try (var db = DriverManager.getConnection(url, System.getenv("DB_USERNAME"), System.getenv("DB_PASSWORD"))) {
            db.setAutoCommit(false);
            try (var inspect = db.prepareStatement("SELECT login_name,password_hash FROM sys_user WHERE id=?");
                 var update = db.prepareStatement("UPDATE sys_user SET password_hash=? WHERE id=?")) {
                for (int id = 1; id <= 15; id++) {
                    inspect.setInt(1, id);
                    String stored;
                    try (var rows = inspect.executeQuery()) {
                        if (!rows.next()) throw new IllegalStateException("Missing demo account " + id);
                        stored = rows.getString(2);
                    }
                    if (!reset && !"DEV_TEST_PLACEHOLDER_NO_LOGIN".equals(stored)) continue;
                    String password = System.getenv("OA_DEMO_PASSWORD_E%03d".formatted(id));
                    if (password == null || password.length() < 16 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
                        throw new IllegalArgumentException("Missing or invalid local password for " + id);
                    }
                    update.setString(1, encoder.encode(password));
                    update.setInt(2, id);
                    if (update.executeUpdate() != 1) throw new IllegalStateException("Account changed concurrently");
                }
                db.commit();
            } catch (Exception failure) {
                db.rollback();
                throw failure;
            }
        }
    }
}
