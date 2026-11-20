package com.yuma.oa.infrastructure.web;

import com.yuma.oa.common.api.ApiResponse;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ServiceInfoController {
    public record ServiceInfo(String name, int apiVersion) {}

    /** 返回服务名和 API 版本供客户端检查。 */
    @GetMapping("/api/v1/info")
    public ApiResponse<ServiceInfo> info() {
        return ApiResponse.success(new ServiceInfo("oa-backend", 1));
    }
}
