package com.yuma.oa.modules.approval.infrastructure.flowable;

import com.yuma.oa.modules.travel.interfaces.BusinessTripController;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Profiles;
import org.springframework.mock.env.MockEnvironment;

import static org.assertj.core.api.Assertions.assertThat;

class FlowableProfileFilterTest {
    @ParameterizedTest
    @CsvSource({
        "default,true,true",
        "local,true,true",
        "flowable-test,true,false",
        "auth-only,false,false",
        "test,false,false"
    })
    void engineAndBusinessEndpointsFollowTheStartupMode(String profile, boolean engine, boolean business) {
        var environment = new MockEnvironment();
        if (!profile.equals("default")) environment.setActiveProfiles(profile);
        var filter = new FlowableProfileFilter();
        filter.setEnvironment(environment);
        assertThat(filter.match(new String[]{"org.flowable.example.Configuration"}, null)).containsExactly(engine);
        var condition = BusinessTripController.class.getAnnotation(Profile.class);
        assertThat(environment.acceptsProfiles(Profiles.of(condition.value()))).isEqualTo(business);
    }
}
