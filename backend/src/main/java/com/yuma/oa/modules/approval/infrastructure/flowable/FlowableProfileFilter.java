package com.yuma.oa.modules.approval.infrastructure.flowable;

import org.springframework.boot.autoconfigure.AutoConfigurationImportFilter;
import org.springframework.boot.autoconfigure.AutoConfigurationMetadata;
import org.springframework.context.EnvironmentAware;
import org.springframework.core.env.Environment;

public class FlowableProfileFilter implements AutoConfigurationImportFilter, EnvironmentAware {
    private boolean enabled;

    @Override
    public void setEnvironment(Environment environment) {
        enabled = environment.matchesProfiles("!test & !auth-only");
    }

    @Override
    public boolean[] match(String[] candidates, AutoConfigurationMetadata metadata) {
        boolean[] matches = new boolean[candidates.length];
        for (int i = 0; i < candidates.length; i++) {
            matches[i] = enabled || candidates[i] == null || !candidates[i].startsWith("org.flowable.");
        }
        return matches;
    }
}
