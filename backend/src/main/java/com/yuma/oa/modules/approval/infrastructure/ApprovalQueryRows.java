package com.yuma.oa.modules.approval.infrastructure;

import java.time.LocalDateTime;

/** 审批查询共用的流程任务和事件投影。 */
public final class ApprovalQueryRows {
    private ApprovalQueryRows() {}

    public record Task(String taskId, String nodeKey, String nodeName, String assignee) {}
    public record Submission(String name, LocalDateTime occurredAt) {}
    public record Event(String action, String actorName, String nodeName, LocalDateTime occurredAt, String comment) {}
    public record Handled(long applicationId, String taskId, String action, LocalDateTime occurredAt, String comment) {}
}
