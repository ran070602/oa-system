package com.yuma.oa.modules.collaboration;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!test & !flowable-test")
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CollaborationController {
    private final CollaborationService service;
    private final EmployeeLoginService login;

    public record NewReport(@NotNull LocalDate reportDate, @Size(max = 4000) String completed,
                            @Size(max = 4000) String nextPlan, @Size(max = 4000) String blockers) {}
    public record EditReport(@NotNull @PositiveOrZero Integer revision, @Size(max = 4000) String completed,
                             @Size(max = 4000) String nextPlan, @Size(max = 4000) String blockers) {}
    public record SubmitReport(@NotNull @PositiveOrZero Integer revision) {}
    public record NewTask(@NotNull @Positive Long assigneeId, @NotBlank @Size(max = 160) String title,
                          @Size(max = 4000) String description, LocalDate dueDate) {}
    public record ChangeTask(@NotNull CollaborationService.TaskStatus status) {}

    @GetMapping("/daily-reports")
    public ApiResponse<PageResult<CollaborationMapper.Report>> reports(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "MINE") CollaborationService.ReportScope scope,
            @RequestParam(defaultValue = "1") long page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(service.reports(employee(jwt), scope, page, size));
    }

    @GetMapping("/daily-reports/{id}")
    public ApiResponse<CollaborationMapper.Report> report(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return ApiResponse.success(service.report(employee(jwt), id));
    }

    @PostMapping("/daily-reports")
    public ApiResponse<CollaborationMapper.Report> createReport(@AuthenticationPrincipal Jwt jwt,
            @Valid @RequestBody NewReport input) {
        return ApiResponse.success(service.createReport(employee(jwt), input.reportDate(), input.completed(), input.nextPlan(), input.blockers()));
    }

    @PutMapping("/daily-reports/{id}")
    public ApiResponse<CollaborationMapper.Report> editReport(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
            @Valid @RequestBody EditReport input) {
        return ApiResponse.success(service.editReport(employee(jwt), id, input.revision(), input.completed(), input.nextPlan(), input.blockers()));
    }

    @PostMapping("/daily-reports/{id}/submit")
    public ApiResponse<CollaborationMapper.Report> submitReport(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
            @Valid @RequestBody SubmitReport input) {
        return ApiResponse.success(service.submitReport(employee(jwt), id, input.revision()));
    }

    @GetMapping("/work-tasks")
    public ApiResponse<PageResult<CollaborationMapper.Task>> tasks(@AuthenticationPrincipal Jwt jwt,
            @RequestParam(defaultValue = "ASSIGNED") CollaborationService.TaskScope scope,
            @RequestParam(defaultValue = "1") long page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(service.tasks(employee(jwt), scope, page, size));
    }

    @GetMapping("/work-tasks/{id}")
    public ApiResponse<CollaborationMapper.Task> task(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return ApiResponse.success(service.task(employee(jwt), id));
    }

    @PostMapping("/work-tasks")
    public ApiResponse<CollaborationMapper.Task> createTask(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody NewTask input) {
        return ApiResponse.success(service.createTask(employee(jwt), input.assigneeId(), input.title(), input.description(), input.dueDate()));
    }

    @PostMapping("/work-tasks/{id}/status")
    public ApiResponse<CollaborationMapper.Task> changeTask(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
            @Valid @RequestBody ChangeTask input) {
        return ApiResponse.success(service.changeTask(employee(jwt), id, input.status()));
    }

    private long employee(Jwt jwt) { return login.current(Long.parseLong(jwt.getSubject())).id(); }
}
