package com.yuma.oa.common.api;

import com.yuma.oa.common.exception.ErrorCode;
import org.slf4j.MDC;

public record ApiResponse<T>(String code, String message, T data, String traceId) {
    /** 封装成功数据并附带本次请求的追踪标识。 */
    public static <T> ApiResponse<T> success(T data) {
        return new ApiResponse<>("OK", "成功", data, MDC.get("traceId"));
    }

    /** 按统一格式返回失败信息并附带追踪标识。 */
    public static ApiResponse<Void> failure(ErrorCode error) {
        return new ApiResponse<>(error.name(), error.message(), null, MDC.get("traceId"));
    }
}
