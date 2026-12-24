package com.yuma.oa.infrastructure.persistence;

import com.baomidou.mybatisplus.core.handlers.MetaObjectHandler;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import org.apache.ibatis.reflection.MetaObject;
import org.springframework.stereotype.Component;

@Component
public class AuditFieldHandler implements MetaObjectHandler {
    /** 仅为声明了插入填充的持久化字段写入审计时间。 */
    @Override
    public void insertFill(MetaObject entity) {
        var now = LocalDateTime.now().truncatedTo(ChronoUnit.MILLIS);
        strictInsertFill(entity, "createdAt", LocalDateTime.class, now);
        strictInsertFill(entity, "updatedAt", LocalDateTime.class, now);
    }

    /** 更新实体时填充声明了更新填充的审计时间。 */
    @Override
    public void updateFill(MetaObject entity) {
        var info = findTableInfo(entity);
        if (info != null && info.getFieldList().stream()
                .anyMatch(field -> field.getProperty().equals("updatedAt") && field.isWithUpdateFill())) {
            setFieldValByName("updatedAt", LocalDateTime.now().truncatedTo(ChronoUnit.MILLIS), entity);
        }
    }
}
