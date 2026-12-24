package com.yuma.oa.modules.im;

import com.yuma.oa.common.api.PageResult;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("!flowable-test")
@RequiredArgsConstructor
public class ImService {
    private final ImMapper messages;
    private final ApplicationEventPublisher events;

    public record Changed(List<Long> employees) {}
    public record Conversation(String id, String peerId, String peerName, String lastSequence,
                               String readSequence, long unread, String lastContent, boolean lastRecalled, Instant updatedAt) {}
    public record Message(String id, String sequence, String senderId, String clientMessageId,
                          String content, Instant sentAt, Instant recalledAt, boolean readByPeer) {}

    /** 创建或复用两个在职员工的唯一私聊会话，并确保双方成员记录存在。 */
    @Transactional
    public String openDirect(long actor, long peer) {
        if (peer <= 0 || peer == actor) throw invalid();
        if (!messages.activeEmployee(peer)) throw missing();
        long low = Math.min(actor, peer);
        long high = Math.max(actor, peer);
        messages.ensureConversation(low, high);
        long id = messages.lockDirect(low, high);
        messages.ensureMembers(id, low, high);
        return Long.toString(id);
    }

    /** 分页返回员工的会话及对方信息，并按最近更新排序。 */
    @Transactional(readOnly = true)
    public PageResult<Conversation> conversations(long actor, long page, int size) {
        limit(size);
        if (page < 1 || page > Long.MAX_VALUE / size) throw invalid();
        long total = messages.countConversations(actor);
        var records = messages.conversations(actor, size, (page - 1) * size).stream()
                .map(row -> new Conversation(Long.toString(row.id()), Long.toString(row.peerId()), row.peerName(),
                        Long.toString(row.lastSequence()), Long.toString(row.readSequence()), row.unread(),
                        row.content(), row.recalledAt() != null, row.updatedAt()))
                .toList();
        return new PageResult<>(page, size, total, records);
    }

    /** 汇总员工各会话中对方发送且尚未读的消息数量。 */
    public long unread(long actor) {
        return messages.unread(actor);
    }

    /** 验证成员资格后按互斥的前后游标读取消息。 */
    @Transactional(readOnly = true)
    public List<Message> messages(long actor, long id, Long before, Long after, int size) {
        limit(size);
        if ((before != null && (before < 1 || after != null)) || (after != null && after < 0)) throw invalid();
        member(id, actor);
        var rows = after == null
                ? messages.messagesBefore(id, before == null ? Long.MAX_VALUE : before, size)
                : messages.messagesAfter(id, after, size);
        return rows.stream().map(this::message).toList();
    }

    /** 在会话锁内分配消息序号，同一客户端消息标识只允许重试相同内容。 */
    @Transactional
    public Message send(long actor, long id, String clientId, String content) {
        if (clientId == null || !clientId.matches("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
                || content == null || content.isBlank() || content.codePointCount(0, content.length()) > 2000) throw invalid();
        long last = lockConversation(id, actor);
        byte[] hash = hash(content);
        var previous = messages.findSentRequest(id, actor, clientId);
        if (previous != null) {
            if (!MessageDigest.isEqual(hash, previous.contentHash())) throw conflict("消息标识已用于其他内容");
            return message(previous);
        }
        if (!messages.activePeer(id, actor)) throw conflict("对方已离职");
        long sequence = last + 1;
        messages.insertMessage(id, sequence, actor, clientId, hash, content);
        messages.updateLastSequence(id, sequence);
        changed(id);
        return message(messages.findMessage(id, sequence));
    }

    /** 撤回本人发送且仍在撤回窗口内的消息，重复撤回可安全重试。 */
    @Transactional
    public void recall(long actor, long messageId) {
        Long id = messages.ownMessageConversation(messageId, actor);
        if (id == null) throw missing();
        lockConversation(id, actor);
        if (messages.recall(messageId, actor) == 0) {
            if (messages.lockRecallState(messageId).recalledAt() != null) return;
            throw conflict("已超过两分钟撤回时限");
        }
        changed(id);
    }

    /** 仅在序号有效且更大时推进当前员工的已读位置。 */
    @Transactional
    public void read(long actor, long id, long sequence) {
        long last = lockConversation(id, actor);
        if (sequence < 0 || sequence > last) throw invalid();
        if (messages.advanceRead(id, actor, sequence) != 0) changed(id);
    }

    /** 将强类型持久化投影转换为对外消息数据，保留字符串主键格式。 */
    private Message message(ImMapper.MessageRow row) {
        return new Message(Long.toString(row.id()), Long.toString(row.messageSequence()), Long.toString(row.senderId()),
                row.clientMessageId(), row.content(), row.sentAt(), row.recalledAt(), row.peerRead());
    }

    /** 为会话所有成员发布变更事件，由提交后监听器通知客户端。 */
    private void changed(long id) {
        var employees = messages.memberIds(id);
        events.publishEvent(new Changed(employees));
    }

    /** 校验当前员工在会话成员表中。 */
    private void member(long id, long actor) {
        if (!messages.isMember(id, actor)) throw missing();
    }

    /** 锁定当前员工有权操作的会话并读取最新消息序号。 */
    private long lockConversation(long id, long actor) {
        Long last = messages.lockLastSequence(id, actor);
        if (last == null) throw missing();
        return last;
    }

    /** 计算用于校验发送幂等请求的正文指纹。 */
    private static byte[] hash(String content) {
        try { return MessageDigest.getInstance("SHA-256").digest(content.getBytes(StandardCharsets.UTF_8)); }
        catch (NoSuchAlgorithmException failure) { throw new IllegalStateException(failure); }
    }

    /** 限制会话和消息查询的单页数量。 */
    private static void limit(int size) { if (size < 1 || size > 100) throw invalid(); }
    /** 构造统一参数错误。 */
    private static ResponseStatusException invalid() { return new ResponseStatusException(HttpStatus.BAD_REQUEST, "请求参数无效"); }
    /** 构造用于隐藏不可见资源的 404 错误。 */
    private static ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND); }
    /** 构造当前消息或会话状态冲突错误。 */
    private static ResponseStatusException conflict(String reason) { return new ResponseStatusException(HttpStatus.CONFLICT, reason); }
}
