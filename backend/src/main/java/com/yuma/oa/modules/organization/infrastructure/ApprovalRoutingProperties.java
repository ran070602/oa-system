package com.yuma.oa.modules.organization.infrastructure;

import java.util.List;
import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/** 财务复核顺序使用稳定员工编号配置，不依赖数据库自增主键。 */
@Data
@Component
@ConfigurationProperties(prefix = "oa.approval.routing")
public class ApprovalRoutingProperties {
    private List<String> financeAlternateEmployeeNos = List.of("E013", "E014");
}
