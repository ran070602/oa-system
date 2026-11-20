package com.yuma.oa.modules.im;

import com.yuma.oa.common.api.PageResult;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!flowable-test")
@RequiredArgsConstructor
public class ImService {
    private final JdbcTemplate jdbc;
    private final ApplicationEventPublisher events;

    public record Changed(List<Long> employees) {}
    public record Conversation(String id, String peerId, String peerName, String lastSequence,
                               String readSequence, long unread, String lastContent, boolean lastRecalled, Instant updatedAt) {}
    public record Message(String id, String sequence, String senderId, String clientMessageId,
                          String content, Instant sentAt, Instant recalledAt, boolean readByPeer) {}
    private record Stored(Message message, byte[] hash) {}

    @Transactional
    public String openDirect(long actor, long peer) {
        if (peer <= 0 || peer == actor) throw invalid();
        if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM org_employee WHERE id=? AND employment_status='ACTIVE')
                """, Boolean.class, peer))) throw missing();
        long low = Math.min(actor, peer);
        long high = Math.max(actor, peer);
        jdbc.update("""
                INSERT INTO im_conversation(direct_low,direct_high) VALUES (?,?)
                ON DUPLICATE KEY UPDATE id=id
                """, low, high);
        long id = jdbc.queryForObject("SELECT id FROM im_conversation WHERE direct_low=? AND direct_high=? FOR UPDATE",
                Long.class, low, high);
        jdbc.update("""
                INSERT INTO im_member(conversation_id,employee_id) VALUES (?,?),(?,?)
                ON DUPLICATE KEY UPDATE read_sequence=read_sequence
                """, id, low, id, high);
        return Long.toString(id);
    }

    @Transactional(readOnly = true)
    public PageResult<Conversation> conversations(long actor, long page, int size) {
        limit(size);
        if (page < 1 || page > Long.MAX_VALUE / size) throw invalid();
        long total = jdbc.queryForObject("SELECT COUNT(*) FROM im_member WHERE employee_id=?", Long.class, actor);
        var records = jdbc.query("""
                SELECT c.id,e.id,e.name,c.last_sequence,m.read_sequence,c.updated_at,latest.content,latest.recalled_at,
                (SELECT COUNT(*) FROM im_message x WHERE x.conversation_id=c.id
                   AND x.message_sequence>m.read_sequence AND x.sender_id<>m.employee_id AND x.recalled_at IS NULL) AS unread
                FROM im_member m JOIN im_conversation c ON c.id=m.conversation_id
                JOIN org_employee e ON e.id=IF(c.direct_low=m.employee_id,c.direct_high,c.direct_low)
                LEFT JOIN im_message latest ON latest.conversation_id=c.id AND latest.message_sequence=c.last_sequence
                WHERE m.employee_id=? ORDER BY c.updated_at DESC,c.id DESC LIMIT ? OFFSET ?
                """, (rs, n) -> new Conversation(id(rs, 1), id(rs, 2), rs.getString(3), id(rs, 4), id(rs, 5),
                rs.getLong("unread"), rs.getString("content"), rs.getTimestamp("recalled_at") != null,
                rs.getTimestamp("updated_at").toInstant()),
                actor, size, (page - 1) * size);
        return new PageResult<>(page, size, total, records);
    }

    public long unread(long actor) {
        return jdbc.queryForObject("""
                SELECT COUNT(*) FROM im_member m JOIN im_message x ON x.conversation_id=m.conversation_id
                WHERE m.employee_id=? AND x.message_sequence>m.read_sequence
                  AND x.sender_id<>m.employee_id AND x.recalled_at IS NULL
                """, Long.class, actor);
    }

    @Transactional(readOnly = true)
    public List<Message> messages(long actor, long id, Long before, Long after, int size) {
        limit(size);
        if ((before != null && (before < 1 || after != null)) || (after != null && after < 0)) throw invalid();
        member(id, actor);
        String cursor = after == null
                ? " AND x.message_sequence < ? ORDER BY x.message_sequence DESC"
                : " AND x.message_sequence > ? ORDER BY x.message_sequence";
        return jdbc.query(MESSAGE_SELECT + " WHERE x.conversation_id=?" + cursor + " LIMIT ?",
                (rs, n) -> message(rs), id, after != null ? after : before == null ? Long.MAX_VALUE : before, size);
    }

    @Transactional
    public Message send(long actor, long id, String clientId, String content) {
        if (clientId == null || !clientId.matches("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
                || content == null || content.isBlank() || content.codePointCount(0, content.length()) > 2000) throw invalid();
        long last = lockConversation(id, actor);
        byte[] hash = hash(content);
        var previous = jdbc.query(MESSAGE_SELECT + " WHERE x.conversation_id=? AND x.sender_id=? AND x.client_message_id=?",
                (rs, n) -> new Stored(message(rs), rs.getBytes("content_hash")), id, actor, clientId);
        if (!previous.isEmpty()) {
            if (!MessageDigest.isEqual(hash, previous.getFirst().hash())) throw conflict("消息标识已用于其他内容");
            return previous.getFirst().message();
        }
        if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM im_member m JOIN org_employee e ON e.id=m.employee_id
                WHERE m.conversation_id=? AND e.id<>? AND e.employment_status='ACTIVE')
                """, Boolean.class, id, actor))) throw conflict("对方已离职");
        jdbc.update("""
                INSERT INTO im_message(conversation_id,message_sequence,sender_id,client_message_id,content_hash,content)
                VALUES (?,?,?,?,?,?)
                """, id, last + 1, actor, clientId, hash, content);
        jdbc.update("UPDATE im_conversation SET last_sequence=?,updated_at=CURRENT_TIMESTAMP(3) WHERE id=?", last + 1, id);
        changed(id);
        return jdbc.query(MESSAGE_SELECT + " WHERE x.conversation_id=? AND x.message_sequence=?",
                (rs, n) -> message(rs), id, last + 1).getFirst();
    }

    @Transactional
    public void recall(long actor, long messageId) {
        var matches = jdbc.query("SELECT conversation_id FROM im_message WHERE id=? AND sender_id=?",
                (rs, n) -> rs.getLong(1), messageId, actor);
        if (matches.isEmpty()) throw missing();
        long id = matches.getFirst();
        lockConversation(id, actor);
        int count = jdbc.update("""
                UPDATE im_message SET recalled_at=CURRENT_TIMESTAMP(3),content=NULL
                WHERE id=? AND sender_id=? AND recalled_at IS NULL
                AND CURRENT_TIMESTAMP(3)<=TIMESTAMPADD(SECOND,120,sent_at)
                """, messageId, actor);
        if (count == 0) {
            var recalled = jdbc.query("SELECT recalled_at FROM im_message WHERE id=? FOR UPDATE",
                    (rs, n) -> rs.getTimestamp(1), messageId);
            if (recalled.getFirst() != null) return;
            throw conflict("已超过两分钟撤回时限");
        }
        changed(id);
    }

    @Transactional
    public void read(long actor, long id, long sequence) {
        long last = lockConversation(id, actor);
        if (sequence < 0 || sequence > last) throw invalid();
        if (jdbc.update("UPDATE im_member SET read_sequence=? WHERE conversation_id=? AND employee_id=? AND read_sequence<?",
                sequence, id, actor, sequence) != 0) changed(id);
    }

    private static final String MESSAGE_SELECT = """
            SELECT x.*,p.read_sequence>=x.message_sequence AS peer_read FROM im_message x
            JOIN im_member p ON p.conversation_id=x.conversation_id AND p.employee_id<>x.sender_id
            """;

    private Message message(ResultSet rs) throws SQLException {
        var recalled = rs.getTimestamp("recalled_at");
        return new Message(id(rs, "id"), id(rs, "message_sequence"), id(rs, "sender_id"),
                rs.getString("client_message_id"), rs.getString("content"), rs.getTimestamp("sent_at").toInstant(),
                recalled == null ? null : recalled.toInstant(), rs.getBoolean("peer_read"));
    }

    private void changed(long id) {
        var employees = jdbc.query("SELECT employee_id FROM im_member WHERE conversation_id=?", (rs, n) -> rs.getLong(1), id);
        events.publishEvent(new Changed(employees));
    }

    private void member(long id, long actor) {
        if (!Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM im_member WHERE conversation_id=? AND employee_id=?)
                """, Boolean.class, id, actor))) throw missing();
    }

    private long lockConversation(long id, long actor) {
        var matches = jdbc.query("""
                SELECT c.last_sequence FROM im_conversation c JOIN im_member m ON m.conversation_id=c.id
                WHERE c.id=? AND m.employee_id=? FOR UPDATE
                """, (rs, n) -> rs.getLong(1), id, actor);
        if (matches.isEmpty()) throw missing();
        return matches.getFirst();
    }

    private static byte[] hash(String content) {
        try { return MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8)); }
        catch (NoSuchAlgorithmException failure) { throw new IllegalStateException(failure); }
    }

    private static String id(ResultSet rs, int column) throws SQLException { return Long.toString(rs.getLong(column)); }
    private static String id(ResultSet rs, String column) throws SQLException { return Long.toString(rs.getLong(column)); }
    private static void limit(int size) { if (size < 1 || size > 100) throw invalid(); }
    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST, "请求参数无效"); }
    private static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND); }
    private static ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT, reason); }
}
