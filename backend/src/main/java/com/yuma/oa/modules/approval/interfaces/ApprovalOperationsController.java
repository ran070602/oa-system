package com.yuma.oa.modules.approval.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.approval.application.*;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!test & !auth-only & !flowable-test")
@RequestMapping("/api/v1/approval-operations/{businessType}/tasks/{taskId}")
@RequiredArgsConstructor
public class ApprovalOperationsController {
    private final EmployeeLoginService login;
    private final ApprovalOperations operations;
    public record Transfer(Long targetEmployeeId,String comment) {}
    public record AddSign(Long targetEmployeeId,String position,String comment) {}
    public record ReturnPrevious(String comment) {}
    @GetMapping("/candidates")
    public ApiResponse<?> candidates(@PathVariable String businessType,@PathVariable String taskId,@AuthenticationPrincipal Jwt jwt,
            @RequestParam String action,@RequestParam(required=false) String keyword,@RequestParam(defaultValue="1") long page,@RequestParam(defaultValue="20") int size) {
        return ApiResponse.success(operations.candidates(ApprovalBusiness.from(businessType),taskId,actor(jwt),action,keyword,page,size));
    }
    @PostMapping("/transfer")
    public ApiResponse<Void> transfer(@PathVariable String businessType,@PathVariable String taskId,@AuthenticationPrincipal Jwt jwt,@RequestBody Transfer request) {
        operations.transfer(ApprovalBusiness.from(businessType),taskId,actor(jwt),target(request.targetEmployeeId()),request.comment());return ApiResponse.success(null);
    }
    @PostMapping("/add-sign")
    public ApiResponse<Void> addSign(@PathVariable String businessType,@PathVariable String taskId,@AuthenticationPrincipal Jwt jwt,@RequestBody AddSign request) {
        operations.addSign(ApprovalBusiness.from(businessType),taskId,actor(jwt),target(request.targetEmployeeId()),request.position(),request.comment());return ApiResponse.success(null);
    }
    @PostMapping("/return-previous")
    public ApiResponse<Void> returnPrevious(@PathVariable String businessType,@PathVariable String taskId,@AuthenticationPrincipal Jwt jwt,@RequestBody ReturnPrevious request) {
        operations.returnPrevious(ApprovalBusiness.from(businessType),taskId,actor(jwt),request.comment());return ApiResponse.success(null);
    }
    private long actor(Jwt jwt){return login.current(Long.parseLong(jwt.getSubject())).id();}
    private long target(Long id){if(id==null||id<=0)throw new com.yuma.oa.common.exception.BusinessException(com.yuma.oa.common.exception.ErrorCode.INVALID_ARGUMENT,java.util.Map.of("targetEmployeeId","请选择目标员工"));return id;}
}
