package com.yuma.oa.infrastructure.web;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.exception.ErrorCode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.ErrorResponse;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@Slf4j
@RestControllerAdvice
public class ApiExceptionHandler {
    /** 输出业务错误的状态、文案和字段反馈。 */
    @ExceptionHandler(BusinessException.class)
    ResponseEntity<ApiResponse<java.util.Map<String, java.util.Map<String, String>>>> businessFailure(BusinessException failure) {
        return ResponseEntity.status(failure.errorCode().status()).body(new ApiResponse<>(failure.code(), failure.getMessage(),
                java.util.Map.of("fieldErrors", failure.fields()), org.slf4j.MDC.get("traceId")));
    }
    /** 将请求体解码失败转换为参数错误，请假接口同时返回字段信息。 */
    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
    ResponseEntity<?> unreadable(org.springframework.http.converter.HttpMessageNotReadableException failure,
                                 jakarta.servlet.http.HttpServletRequest request) {
        if (request.getRequestURI().startsWith(request.getContextPath() + "/api/v1/leave-applications")) {
            String field = "request";
            Throwable cause = failure.getMostSpecificCause();
            if (cause instanceof com.fasterxml.jackson.databind.JsonMappingException mapping && !mapping.getPath().isEmpty()) {
                String name = mapping.getPath().getFirst().getFieldName();
                if (name != null) field = name;
            } else if (failure.getCause() instanceof com.fasterxml.jackson.databind.JsonMappingException mapping && !mapping.getPath().isEmpty()) {
                String name = mapping.getPath().getFirst().getFieldName();
                if (name != null) field = name;
            }
            return ResponseEntity.badRequest().body(new ApiResponse<>(ErrorCode.INVALID_ARGUMENT.name(), ErrorCode.INVALID_ARGUMENT.message(),
                    java.util.Map.of("fieldErrors", java.util.Map.of(field, "请检查字段格式")), org.slf4j.MDC.get("traceId")));
        }
        return ResponseEntity.badRequest().body(ApiResponse.failure(ErrorCode.INVALID_ARGUMENT));
    }

    @ExceptionHandler({org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class,
            jakarta.validation.ConstraintViolationException.class})
    /** 统一返回类型转换和参数约束错误。 */
    ResponseEntity<ApiResponse<Void>> invalidInput() {
        return ResponseEntity.badRequest().body(ApiResponse.failure(ErrorCode.INVALID_ARGUMENT));
    }

    /** 将框架拒绝访问转换为统一的 403 响应。 */
    @ExceptionHandler(org.springframework.security.access.AccessDeniedException.class)
    ResponseEntity<ApiResponse<Void>> forbidden() {
        return ResponseEntity.status(403).body(ApiResponse.failure(ErrorCode.FORBIDDEN));
    }

    /** 保留框架异常的状态和响应头，并记录服务端错误。 */
    @ExceptionHandler(Exception.class)
    ResponseEntity<ApiResponse<Void>> handle(Exception exception) {
        int status = exception instanceof ErrorResponse error ? error.getStatusCode().value() : 500;
        if (status >= 500) {
            log.error("Unhandled request failure", exception);
        }
        var response = ResponseEntity.status(status);
        if (exception instanceof ErrorResponse error) {
            response.headers(error.getHeaders());
        }
        return response.body(ApiResponse.failure(ErrorCode.fromStatus(status)));
    }
}
