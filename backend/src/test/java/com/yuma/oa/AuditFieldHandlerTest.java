package com.yuma.oa;

import com.baomidou.mybatisplus.annotation.FieldFill;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.yuma.oa.infrastructure.persistence.AuditFieldHandler;
import java.time.LocalDateTime;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.apache.ibatis.reflection.SystemMetaObject;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class AuditFieldHandlerTest {
    static class Row {
        @TableId Long id;
        @TableField(fill = FieldFill.INSERT) LocalDateTime createdAt;
        @TableField(fill = FieldFill.INSERT_UPDATE) LocalDateTime updatedAt;
    }

    @Test
    void insertAndUpdateRespectColumnPolicies() {
        var assistant = new MapperBuilderAssistant(new MybatisConfiguration(), "unit-test");
        assistant.setCurrentNamespace("auditTest");
        TableInfoHelper.initTableInfo(assistant, Row.class);
        var row = new Row();
        var meta = SystemMetaObject.forObject(row);
        var handler = new AuditFieldHandler();
        handler.insertFill(meta);
        var created = row.createdAt;
        assertThat(created).isNotNull().isEqualTo(row.updatedAt);
        assertThat(created.getNano() % 1_000_000).isZero();

        row.updatedAt = created.minusDays(1);
        handler.updateFill(meta);
        assertThat(row.createdAt).isEqualTo(created);
        assertThat(row.updatedAt).isAfterOrEqualTo(created);
    }
}
