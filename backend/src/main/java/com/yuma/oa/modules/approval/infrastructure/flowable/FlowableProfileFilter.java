package com.yuma.oa.modules.approval.infrastructure.flowable;

import org.springframework.boot.autoconfigure.AutoConfigurationImportFilter;
import org.springframework.boot.autoconfigure.AutoConfigurationMetadata;
import org.springframework.context.EnvironmentAware;
import org.springframework.core.env.Environment;

public class FlowableProfileFilter implements AutoConfigurationImportFilter, EnvironmentAware {
    private boolean enabled;

    /** 保存用于判断流程引擎启用条件的启动环境。 */
    @Override
    public void setEnvironment(Environment environment) {
        enabled = environment.matchesProfiles("!test & !auth-only");
    }

    /** 按当前 Profile 决定是否加载 Flowable 自动配置。 */
    @Override
    public boolean[] match(String[] candidates, AutoConfigurationMetadata metadata) {
        boolean[] matches = new boolean[candidates.length];
        for (int i = 0; i < candidates.length; i++) {
            matches[i] = enabled || candidates[i] == null || !candidates[i].startsWith("org.flowable.");
        }
        return matches;
    }
}
