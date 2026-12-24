package com.yuma.oa.modules.collaboration;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!test & !flowable-test")
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PersonalWorkController {
    private final EmployeeLoginService login;
    private final TodoService todos;
    private final ScheduleService schedules;
    private final Environment environment;

    public record NewSchedule(@NotBlank @Size(max = 160) String title, @Size(max = 4000) String description,
                              @NotNull OffsetDateTime startAt, @NotNull OffsetDateTime endAt) {}
    public record EditSchedule(@NotNull @PositiveOrZero Integer revision, @NotBlank @Size(max = 160) String title,
                               @Size(max = 4000) String description, @NotNull OffsetDateTime startAt,
                               @NotNull OffsetDateTime endAt) {}
    public record CancelSchedule(@NotNull @PositiveOrZero Integer revision) {}

    @GetMapping("/my-todos")
    public ApiResponse<PageResult<TodoMapper.Todo>> todos(@AuthenticationPrincipal Jwt jwt, Authentication authentication,
            @RequestParam(defaultValue = "ALL") TodoService.Scope scope, @RequestParam(defaultValue = "1") long page,
            @RequestParam(defaultValue = "20") int size) {
        var employee = login.current(Long.parseLong(jwt.getSubject()));
        boolean canApprove = environment.matchesProfiles("!auth-only") && authentication.getAuthorities().stream()
                .anyMatch(authority -> authority.getAuthority().equals("leave.decide"));
        return ApiResponse.success(todos.list(employee.id(), employee.employeeNo(), canApprove, scope, page, size));
    }

    @GetMapping("/schedules")
    public ApiResponse<PageResult<ScheduleService.Item>> schedules(@AuthenticationPrincipal Jwt jwt,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "1") long page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(schedules.list(employee(jwt), from, to, page, size));
    }

    @GetMapping("/schedules/task-deadlines")
    public ApiResponse<PageResult<ScheduleMapper.Deadline>> deadlines(@AuthenticationPrincipal Jwt jwt,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "1") long page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(schedules.deadlines(employee(jwt), from, to, page, size));
    }

    @GetMapping("/schedules/{id}")
    public ApiResponse<ScheduleService.Item> schedule(@AuthenticationPrincipal Jwt jwt, @PathVariable long id) {
        return ApiResponse.success(schedules.find(employee(jwt), id));
    }

    @PostMapping("/schedules")
    public ApiResponse<ScheduleService.Item> create(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody NewSchedule input) {
        return ApiResponse.success(schedules.create(employee(jwt), input.title(), input.description(), input.startAt(), input.endAt()));
    }

    @PutMapping("/schedules/{id}")
    public ApiResponse<ScheduleService.Item> edit(@AuthenticationPrincipal Jwt jwt, @PathVariable long id, @Valid @RequestBody EditSchedule input) {
        return ApiResponse.success(schedules.edit(employee(jwt), id, input.revision(), input.title(),
                input.description(), input.startAt(), input.endAt()));
    }

    @PostMapping("/schedules/{id}/cancel")
    public ApiResponse<ScheduleService.Item> cancel(@AuthenticationPrincipal Jwt jwt, @PathVariable long id,
            @Valid @RequestBody CancelSchedule input) {
        return ApiResponse.success(schedules.cancel(employee(jwt), id, input.revision()));
    }

    private long employee(Jwt jwt) { return login.current(Long.parseLong(jwt.getSubject())).id(); }
}
