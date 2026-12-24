package com.yuma.oa.modules.system.infrastructure;

import java.time.LocalDateTime;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

@Mapper
public interface AuthSessionMapper {
    record Session(String id, long userId, byte[] refreshHash, byte[] previousRefreshHash,
                   boolean previousValid, LocalDateTime expiresAt, LocalDateTime revokedAt) {}

    /** 保存新登录会话及刷新令牌摘要。 */
    @Insert("INSERT INTO sys_auth_session (id, user_id, refresh_hash, expires_at) VALUES (#{id}, #{userId}, #{hash}, #{expiresAt})")
    int create(String id, long userId, byte[] hash, LocalDateTime expiresAt);

    /** 锁定指定会话并读取刷新凭证及轮换窗口。 */
    @Select("SELECT id, user_id AS userId, refresh_hash AS refreshHash, previous_refresh_hash AS previousRefreshHash, COALESCE(rotated_at > UTC_TIMESTAMP(3) - INTERVAL 15 SECOND, FALSE) AS previousValid, expires_at AS expiresAt, revoked_at AS revokedAt FROM sys_auth_session WHERE id = #{id} FOR UPDATE")
    Session lock(String id);

    /** 检查指定账号的会话是否仍有效。 */
    @Select("SELECT EXISTS(SELECT 1 FROM sys_auth_session WHERE id = #{id} AND user_id = #{userId} AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3))")
    boolean active(String id, long userId);

    /** 轮换刷新凭证并记录前一枚凭证摘要。 */
    @Update("UPDATE sys_auth_session SET previous_refresh_hash = refresh_hash, refresh_hash = #{newHash}, rotated_at = UTC_TIMESTAMP(3) WHERE id = #{id} AND refresh_hash = #{oldHash} AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(3)")
    int rotate(String id, byte[] oldHash, byte[] newHash);

    /** 撤销指定登录会话。 */
    @Update("UPDATE sys_auth_session SET revoked_at = UTC_TIMESTAMP(3) WHERE id = #{id} AND revoked_at IS NULL")
    int revoke(String id);

    /** 撤销该账号所有尚未撤销的会话。 */
    @Update("UPDATE sys_auth_session SET revoked_at = UTC_TIMESTAMP(3) WHERE user_id = #{userId} AND revoked_at IS NULL")
    int revokeAll(long userId);
}
