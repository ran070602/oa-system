package com.yuma.oa.common.exception;

public enum ErrorCode {
    INVALID_ARGUMENT(400, "请求参数无效"), UNAUTHENTICATED(401, "需要登录"), FORBIDDEN(403, "无权操作"),
    NOT_FOUND(404, "资源不存在"), CONFLICT(409, "状态冲突"), REQUEST_ERROR(400, "请求失败"), INTERNAL_ERROR(500, "系统错误"),
    START_TIME_IN_PAST(400, "开始时间不能早于当前时间"),
    IDEMPOTENCY_KEY_REUSED(409, "请求标识已用于其他申请"),
    APPLICATION_STATE_CHANGED(409, "申请状态已变化"),
    TASK_ALREADY_PROCESSED(409, "任务已处理"),
    LEAVE_TIME_OVERLAP(409, "该时段已有请假或出差申请"),
    OVERTIME_TIME_OVERLAP(409, "该时段已有加班申请"),
    STAFF_APPLICATION_EXISTS(409, "已有审批中或已同意的同类人事申请"),
    APPROVER_UNAVAILABLE(422, "无法确定审批人，请联系管理员"),
    APPLICANT_APPROVAL_UNSUPPORTED(422, "无法确定审批人，请联系管理员");

    private final int status;
    private final String message;

    /** 定义业务错误的默认 HTTP 状态和中文文案。 */
    ErrorCode(int status, String message) {
        this.status = status;
        this.message = message;
    }

    /** 返回主动抛出业务异常时使用的 HTTP 状态。 */
    public int status() {
        return status;
    }

    /** 返回该错误的默认中文文案。 */
    public String message() {
        return message;
    }

    /** 按框架返回的 HTTP 状态选取通用错误码。 */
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
