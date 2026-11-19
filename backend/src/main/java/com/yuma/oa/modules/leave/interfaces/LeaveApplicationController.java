package com.yuma.oa.modules.leave.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.leave.domain.LeaveRules;
import com.yuma.oa.modules.leave.application.LeaveException;
import com.yuma.oa.modules.leave.application.LeaveSubmissionService;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/leave-applications")
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class LeaveApplicationController {
    private final EmployeeLoginService login;
    private final ApproverDirectory approvers;
    private final LeaveSubmissionService submissions;

    public record Request(String leaveType, @com.fasterxml.jackson.annotation.JsonFormat(shape = com.fasterxml.jackson.annotation.JsonFormat.Shape.STRING) OffsetDateTime startTime,
                          @com.fasterxml.jackson.annotation.JsonFormat(shape = com.fasterxml.jackson.annotation.JsonFormat.Shape.STRING) OffsetDateTime endTime) {}
    public record EstimatedNode(String nodeName, String assigneeName) {}
    public record Preview(long durationHours, List<EstimatedNode> estimatedNodes) {}

    @PostMapping
    @org.springframework.security.access.prepost.PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<LeaveSubmissionService.Receipt> submit(@AuthenticationPrincipal Jwt jwt,
            @RequestBody LeaveSubmissionService.Request request) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        return ApiResponse.success(submissions.submit(employee.id(), request));
    }

    @PostMapping("/preview")
    @org.springframework.security.access.prepost.PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<Preview> preview(@AuthenticationPrincipal Jwt jwt, @RequestBody Request request) {
        long hours;
        try {
            hours = LeaveRules.durationHours(request.leaveType(), request.startTime(), request.endTime(), Instant.now());
        } catch (IllegalArgumentException failure) {
            String field = failure.getMessage();
            if ("startTimeInPast".equals(field)) throw new LeaveException(400, "START_TIME_IN_PAST", "开始时间不能早于当前时间", java.util.Map.of("startTime", "请选择未来时间"));
            throw new LeaveException(400, "INVALID_ARGUMENT", "请求参数无效", java.util.Map.of(field, "请检查字段"));
        }
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        List<ApproverDirectory.Approver> resolved;
        try {
            resolved = approvers.resolveLeaveApprovers(employee.id(), hours);
        } catch (IllegalStateException failure) {
            throw new LeaveException(422, failure.getMessage(), "无法确定审批人，请联系管理员", java.util.Map.of());
        }
        var nodes = new java.util.ArrayList<EstimatedNode>();
        for (var person : resolved) nodes.add(new EstimatedNode(nodes.isEmpty() ? "一级审批" : "二级审批", person.name()));
        return ApiResponse.success(new Preview(hours, List.copyOf(nodes)));
    }
}
