package com.yuma.oa.modules.travel.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.modules.system.application.EmployeeLoginService;
import com.yuma.oa.modules.travel.application.TravelExpenseAttachmentService;
import com.yuma.oa.modules.travel.application.TravelExpenseDraftService;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/v1/travel-expense-drafts")
@Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class TravelExpenseDraftController {
    private final EmployeeLoginService login;
    private final TravelExpenseDraftService drafts;
    private final TravelExpenseAttachmentService attachments;
    public record Id(String id) {}

    /** 列出当前员工最近的报销草稿。 */
    @GetMapping
    public ApiResponse<?> mine(@AuthenticationPrincipal Jwt jwt) {
        return ApiResponse.success(drafts.mine(login.current(Long.parseLong(jwt.getSubject())).id()));
    }

    /** 查询当前员工指定草稿的附件列表。 */
    @GetMapping("/{draftId}/attachments")
    public ApiResponse<?> list(@AuthenticationPrincipal Jwt jwt, @PathVariable long draftId) {
        return ApiResponse.success(attachments.list(login.current(Long.parseLong(jwt.getSubject())).id(),draftId));
    }

    /** 创建当前员工的报销草稿。 */
    @PostMapping
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<Id> create(@AuthenticationPrincipal Jwt jwt, @RequestBody TravelExpenseDraftService.Request request) {
        return ApiResponse.success(new Id(drafts.create(login.current(Long.parseLong(jwt.getSubject())).id(),request)));
    }

    /** 为当前员工的报销草稿上传附件。 */
    @PostMapping(value="/{draftId}/attachments",consumes=MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAuthority('leave.submit')")
    public ApiResponse<Id> upload(@AuthenticationPrincipal Jwt jwt, @PathVariable long draftId, @RequestPart("file") MultipartFile file) throws IOException {
        return ApiResponse.success(new Id(attachments.upload(login.current(Long.parseLong(jwt.getSubject())).id(),draftId,file)));
    }

    /** 下载当前员工有权访问的草稿附件。 */
    @GetMapping("/attachments/{id}")
    public ResponseEntity<byte[]> download(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) throws IOException {
        var file = attachments.download(login.current(Long.parseLong(jwt.getSubject())).id(),id);
        return ResponseEntity.ok().header(HttpHeaders.CONTENT_DISPOSITION,ContentDisposition.attachment().filename(file.name(),StandardCharsets.UTF_8).build().toString())
                .header("X-Content-Type-Options","nosniff").contentType(MediaType.APPLICATION_OCTET_STREAM).body(file.bytes());
    }
}
