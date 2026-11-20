package com.yuma.oa.modules.approval.infrastructure.flowable;

import com.yuma.oa.common.api.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Date;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.flowable.engine.HistoryService;
import org.flowable.engine.RuntimeService;
import org.flowable.engine.TaskService;
import org.flowable.task.api.TaskInfo;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@Tag(name = "本机两级审批验证", description = "仅用于 flowable-test，操作人字段为模拟身份")
@RestController
@Profile("flowable-test")
@RequestMapping("/api/dev/flowable")
@RequiredArgsConstructor
public class FlowableDebugController {
    static final String PROCESS_KEY = "twoLevelApproval";
    private final RuntimeService runtime;
    private final TaskService tasks;
    private final HistoryService history;

    public record Start(@NotBlank @Size(max = 128) @Schema(example = "LEAVE-DEMO-001") String businessKey,
                        @NotBlank @Size(max = 64) @Schema(example = "E003") String applicantId,
                        @NotBlank @Size(max = 64) @Schema(example = "E002") String firstApproverId,
                        @NotBlank @Size(max = 64) @Schema(example = "E001") String secondApproverId) {}
    public record Decision(@NotBlank @Size(max = 64) @Schema(example = "E002") String operatorId,
                           @NotBlank @Size(max = 1000) @Schema(example = "一级审批通过") String comment) {}
    public record InstanceId(String processInstanceId) {}
    public record TaskView(String taskId, String processInstanceId, String node, String name, String assignee) {
        /** 将引擎任务转换为沙箱接口的任务信息。 */
        static TaskView from(TaskInfo task) {
            return new TaskView(task.getId(), task.getProcessInstanceId(), task.getTaskDefinitionKey(),
                    task.getName(), task.getAssignee());
        }
    }
    public record HistoryEntry(TaskView task, Date endTime) {}
    public record State(String processInstanceId, String businessKey, String status,
                        List<TaskView> activeTasks, List<HistoryEntry> historyTasks) {}

    /** 在流程沙箱中按业务键发起技术验证流程。 */
    @PostMapping("/process-instances")
    @Operation(summary = "启动两级审批", description = "返回 processInstanceId；每次调用创建新实例。")
    public ApiResponse<InstanceId> start(@Valid @RequestBody Start input) {
        var instance = runtime.startProcessInstanceByKey(PROCESS_KEY, input.businessKey(),
                Map.of("applicantId", input.applicantId(), "firstApproverId", input.firstApproverId(),
                        "secondApproverId", input.secondApproverId()));
        return ApiResponse.success(new InstanceId(instance.getId()));
    }

    /** 查询沙箱里指定人员的当前待办。 */
    @GetMapping("/tasks")
    @Operation(summary = "按办理人查询当前待办", description = "使用 processInstanceId 区分不同测试的任务。")
    public ApiResponse<List<TaskView>> pending(@RequestParam @NotBlank String assignee) {
        return ApiResponse.success(tasks.createTaskQuery().processDefinitionKey(PROCESS_KEY)
                .taskAssignee(assignee).active().list().stream().map(TaskView::from).toList());
    }

    /** 办理沙箱任务并检查其当前受理人。 */
    @PostMapping("/tasks/{taskId}/complete")
    @Operation(summary = "提交当前审批并推进流程", description = "模拟操作人不匹配返回 403，任务不存在或已结束返回 404。")
    @Transactional
    public ApiResponse<InstanceId> complete(@PathVariable String taskId, @Valid @RequestBody Decision decision) {
        var task = tasks.createTaskQuery().processDefinitionKey(PROCESS_KEY).taskId(taskId).active().singleResult();
        if (task == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        if (!decision.operatorId().equals(task.getAssignee())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        tasks.addComment(taskId, task.getProcessInstanceId(), decision.comment());
        tasks.complete(taskId, decision.operatorId());
        return ApiResponse.success(new InstanceId(task.getProcessInstanceId()));
    }

    /** 读取沙箱流程运行位置和引擎历史。 */
    @GetMapping("/process-instances/{processInstanceId}")
    @Operation(summary = "查询实例状态与历史任务", description = "ENDED 表示已结束。历史任务的 endTime 为空表示仍在办理。")
    @Transactional(readOnly = true)
    public ApiResponse<State> state(@PathVariable String processInstanceId) {
        var process = history.createHistoricProcessInstanceQuery().processDefinitionKey(PROCESS_KEY)
                .processInstanceId(processInstanceId).singleResult();
        if (process == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        var active = tasks.createTaskQuery().processInstanceId(processInstanceId).active()
                .list().stream().map(TaskView::from).toList();
        var timeline = history.createHistoricTaskInstanceQuery().processInstanceId(processInstanceId)
                .orderByHistoricTaskInstanceStartTime().asc().list().stream()
                .map(task -> new HistoryEntry(TaskView.from(task), task.getEndTime())).toList();
        return ApiResponse.success(new State(processInstanceId, process.getBusinessKey(),
                process.getEndTime() == null ? "RUNNING" : "ENDED", active, timeline));
    }
}
