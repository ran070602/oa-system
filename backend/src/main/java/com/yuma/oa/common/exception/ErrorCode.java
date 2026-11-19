package com.yuma.oa.common.exception;

public enum ErrorCode {
    INVALID_ARGUMENT("请求参数无效"), UNAUTHENTICATED("需要登录"), FORBIDDEN("无权操作"),
    NOT_FOUND("资源不存在"), CONFLICT("状态冲突"), REQUEST_ERROR("请求失败"), INTERNAL_ERROR("系统错误");

    private final String message;

    ErrorCode(String message) {
        this.message = message;
    }

    public String message() {
        return message;
    }

    public static ErrorCode fromStatus(int status) {
        return switch (status) {
            case 400 -> INVALID_ARGUMENT;
            case 401 -> UNAUTHENTICATED;
            case 403 -> FORBIDDEN;
            case 404 -> NOT_FOUND;
            case 409 -> CONFLICT;
            default -> status >= 500 ? INTERNAL_ERROR : REQUEST_ERROR;
        };
    }
}
