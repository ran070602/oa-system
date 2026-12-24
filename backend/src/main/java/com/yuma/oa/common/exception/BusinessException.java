package com.yuma.oa.common.exception;

import java.util.Map;

/** 携带 API 错误码和字段反馈的预期业务异常。 */
public class BusinessException extends RuntimeException {
    private final ErrorCode errorCode;
    private final Map<String, String> fields;

    /** 使用错误码的默认文案。 */
    public BusinessException(ErrorCode errorCode) {
        this(errorCode, errorCode.message(), Map.of());
    }

    /** 使用默认文案，并返回具体字段的校验反馈。 */
    public BusinessException(ErrorCode errorCode, Map<String, String> fields) {
        this(errorCode, errorCode.message(), fields);
    }

    /** 保留该业务场景已约定的文案。 */
    public BusinessException(ErrorCode errorCode, String message) {
        this(errorCode, message, Map.of());
    }

    /** 保存供 HTTP 异常处理器使用的错误码、文案和不可变字段反馈。 */
    private BusinessException(ErrorCode errorCode, String message, Map<String, String> fields) {
        super(message);
        this.errorCode = errorCode;
        this.fields = Map.copyOf(fields);
    }

    /** 返回用于组装 HTTP 响应的错误定义。 */
    public ErrorCode errorCode() {
        return errorCode;
    }

    /** 返回客户端契约中的字符串错误码。 */
    public String code() {
        return errorCode.name();
    }

    /** 返回客户端可用于标注表单字段的校验详情。 */
    public Map<String, String> fields() {
        return fields;
    }
}
