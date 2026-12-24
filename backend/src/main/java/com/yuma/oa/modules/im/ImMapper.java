package com.yuma.oa.modules.im;

import java.time.Instant;
import java.util.List;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Update;
import org.apache.ibatis.annotations.Options;

@Mapper
public interface ImMapper {
    record ConversationRow(long id, long peerId, String peerName, long lastSequence, long readSequence,
                           Instant updatedAt, String content, Instant recalledAt, long unread) {}

    record MessageRow(long id, long messageSequence, long senderId, String clientMessageId,
                      String content, Instant sentAt, Instant recalledAt, boolean peerRead, byte[] contentHash) {}

    record RecallState(long id, Instant recalledAt) {}

    String MESSAGE_SELECT = """
            SELECT x.id,x.message_sequence,x.sender_id,x.client_message_id,x.content,x.sent_at,x.recalled_at,
                   p.read_sequence>=x.message_sequence AS peer_read,x.content_hash
            FROM im_message x JOIN im_member p ON p.conversation_id=x.conversation_id AND p.employee_id<>x.sender_id
            """;

    /** 判断目标员工是否在职。 */
    @Select("SELECT EXISTS(SELECT 1 FROM org_employee WHERE id=#{employeeId} AND employment_status='ACTIVE')")
    boolean activeEmployee(long employeeId);

    /** 以固定员工顺序创建或复用唯一私聊会话。 */
    @Insert("""
            INSERT INTO im_conversation(direct_low,direct_high) VALUES (#{low},#{high})
            ON DUPLICATE KEY UPDATE id=id
            """)
    int ensureConversation(long low, long high);

    /** 锁定两个员工的唯一私聊会话并读取主键。 */
    @Select("SELECT id FROM im_conversation WHERE direct_low=#{low} AND direct_high=#{high} FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    long lockDirect(long low, long high);

    /** 确保双方成员记录存在，保留原已读序号。 */
    @Insert("""
            INSERT INTO im_member(conversation_id,employee_id) VALUES (#{id},#{low}),(#{id},#{high})
            ON DUPLICATE KEY UPDATE read_sequence=read_sequence
            """)
    int ensureMembers(long id, long low, long high);

    /** 统计当前员工加入的会话数。 */
    @Select("SELECT COUNT(*) FROM im_member WHERE employee_id=#{actor}")
    long countConversations(long actor);

    /** 按会话更新时间分页查询对方信息、最新消息及未读数。 */
    @Select("""
            SELECT c.id,e.id AS peer_id,e.name AS peer_name,c.last_sequence,m.read_sequence,c.updated_at,latest.content,latest.recalled_at,
            (SELECT COUNT(*) FROM im_message x WHERE x.conversation_id=c.id
               AND x.message_sequence>m.read_sequence AND x.sender_id<>m.employee_id AND x.recalled_at IS NULL) AS unread
            FROM im_member m JOIN im_conversation c ON c.id=m.conversation_id
            JOIN org_employee e ON e.id=IF(c.direct_low=m.employee_id,c.direct_high,c.direct_low)
            LEFT JOIN im_message latest ON latest.conversation_id=c.id AND latest.message_sequence=c.last_sequence
            WHERE m.employee_id=#{actor} ORDER BY c.updated_at DESC,c.id DESC LIMIT #{size} OFFSET #{offset}
            """)
    List<ConversationRow> conversations(long actor, int size, long offset);

    /** 汇总当前员工尚未读的对方消息。 */
    @Select("""
            SELECT COUNT(*) FROM im_member m JOIN im_message x ON x.conversation_id=m.conversation_id
            WHERE m.employee_id=#{actor} AND x.message_sequence>m.read_sequence
              AND x.sender_id<>m.employee_id AND x.recalled_at IS NULL
            """)
    long unread(long actor);

    /** 查询游标之前的消息，按新到旧返回。 */
    @Select(MESSAGE_SELECT + "WHERE x.conversation_id=#{id} AND x.message_sequence < #{sequence} ORDER BY x.message_sequence DESC LIMIT #{size}")
    List<MessageRow> messagesBefore(long id, long sequence, int size);

    /** 查询游标之后的消息，按旧到新返回。 */
    @Select(MESSAGE_SELECT + "WHERE x.conversation_id=#{id} AND x.message_sequence > #{sequence} ORDER BY x.message_sequence LIMIT #{size}")
    List<MessageRow> messagesAfter(long id, long sequence, int size);

    /** 查询同一发送人在本会话中已使用的消息标识。 */
    @Select(MESSAGE_SELECT + "WHERE x.conversation_id=#{id} AND x.sender_id=#{actor} AND x.client_message_id=#{clientId}")
    MessageRow findSentRequest(long id, long actor, String clientId);

    /** 按会话和消息序号读取新写入的消息。 */
    @Select(MESSAGE_SELECT + "WHERE x.conversation_id=#{id} AND x.message_sequence=#{sequence}")
    MessageRow findMessage(long id, long sequence);

    /** 检查会话对方仍在职。 */
    @Select("""
            SELECT EXISTS(SELECT 1 FROM im_member m JOIN org_employee e ON e.id=m.employee_id
            WHERE m.conversation_id=#{id} AND e.id<>#{actor} AND e.employment_status='ACTIVE')
            """)
    boolean activePeer(long id, long actor);

    /** 在会话锁内持久化消息及其幂等指纹。 */
    @Insert("""
            INSERT INTO im_message(conversation_id,message_sequence,sender_id,client_message_id,content_hash,content)
            VALUES (#{id},#{sequence},#{actor},#{clientId},#{hash},#{content})
            """)
    int insertMessage(long id, long sequence, long actor, String clientId, byte[] hash, String content);

    /** 更新会话最新消息序号和时间。 */
    @Update("UPDATE im_conversation SET last_sequence=#{sequence},updated_at=CURRENT_TIMESTAMP(3) WHERE id=#{id}")
    int updateLastSequence(long id, long sequence);

    /** 只返回当前员工本人发送消息的会话。 */
    @Select("SELECT conversation_id FROM im_message WHERE id=#{messageId} AND sender_id=#{actor}")
    Long ownMessageConversation(long messageId, long actor);

    /** 在撤回窗口内清空指定发送人的消息正文。 */
    @Update("""
            UPDATE im_message SET recalled_at=CURRENT_TIMESTAMP(3),content=NULL
            WHERE id=#{messageId} AND sender_id=#{actor} AND recalled_at IS NULL
            AND CURRENT_TIMESTAMP(3)<=TIMESTAMPADD(SECOND,120,sent_at)
            """)
    int recall(long messageId, long actor);

    /** 锁读撤回状态，识别同一消息已被并发撤回。 */
    @Select("SELECT id,recalled_at FROM im_message WHERE id=#{messageId} FOR UPDATE")
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    RecallState lockRecallState(long messageId);

    /** 单调推进当前员工的已读序号。 */
    @Update("UPDATE im_member SET read_sequence=#{sequence} WHERE conversation_id=#{id} AND employee_id=#{actor} AND read_sequence<#{sequence}")
    int advanceRead(long id, long actor, long sequence);

    /** 查询需要收到会话变更通知的员工。 */
    @Select("SELECT employee_id FROM im_member WHERE conversation_id=#{id}")
    List<Long> memberIds(long id);

    /** 验证当前员工是否属于该会话。 */
    @Select("SELECT EXISTS(SELECT 1 FROM im_member WHERE conversation_id=#{id} AND employee_id=#{actor})")
    boolean isMember(long id, long actor);

    /** 在会话成员范围内锁读最新消息序号。 */
    @Select("""
            SELECT c.last_sequence FROM im_conversation c JOIN im_member m ON m.conversation_id=c.id
            WHERE c.id=#{id} AND m.employee_id=#{actor} FOR UPDATE
            """)
    @Options(flushCache = Options.FlushCachePolicy.TRUE)
    Long lockLastSequence(long id, long actor);
}
