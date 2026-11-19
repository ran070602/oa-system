package com.yuma.oa.modules.system.infrastructure;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;
import java.util.List;

@Mapper
public interface LoginAccountMapper {
    record Credentials(long id, String passwordHash) {}

    @Select("SELECT id, password_hash FROM sys_user WHERE login_name = #{loginName} AND enabled = 1")
    Credentials credentials(String loginName);

    @Select("SELECT password_hash FROM sys_user WHERE id = #{id} AND enabled = 1 FOR SHARE")
    String lockLoginPassword(long id);

    @Select("SELECT password_hash FROM sys_user WHERE id = #{id} AND enabled = 1 FOR UPDATE")
    String lockPasswordForChange(long id);

    @Update("UPDATE sys_user SET password_hash = #{newHash} WHERE id = #{id} AND enabled = 1")
    int updatePassword(long id, String newHash);

    @Select("SELECT EXISTS(SELECT 1 FROM sys_user WHERE id = #{id} AND enabled = 1)")
    boolean enabled(long id);

    @Select("""
            SELECT EXISTS(SELECT 1 FROM sys_user_role ur
              JOIN sys_role_permission rp ON rp.role_id = ur.role_id
              JOIN sys_permission p ON p.id = rp.permission_id
              WHERE ur.user_id = #{id} AND p.permission_code = #{permission})
            """)
    boolean permitted(long id, String permission);

    @Select("SELECT r.role_code FROM sys_user_role ur JOIN sys_role r ON r.id=ur.role_id WHERE ur.user_id=#{id} ORDER BY r.role_code")
    List<String> roles(long id);

    @Select("""
            SELECT DISTINCT p.permission_code FROM sys_user_role ur
            JOIN sys_role_permission rp ON rp.role_id=ur.role_id
            JOIN sys_permission p ON p.id=rp.permission_id
            WHERE ur.user_id=#{id} ORDER BY p.permission_code
            """)
    List<String> permissions(long id);
}
