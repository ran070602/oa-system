package com.yuma.oa.modules.search;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.api.PageResult;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("!test & !flowable-test")
@RequestMapping("/api/v1/search")
@RequiredArgsConstructor
public class GlobalSearchController {
    private final GlobalSearchService search;

    @GetMapping
    public ApiResponse<PageResult<GlobalSearchMapper.Hit>> search(@AuthenticationPrincipal Jwt jwt,
            @RequestParam String q, @RequestParam(required = false) GlobalSearchService.Type type,
            @RequestParam(defaultValue = "1") long page, @RequestParam(defaultValue = "20") int size) {
        return ApiResponse.success(search.search(Long.parseLong(jwt.getSubject()), q, type, page, size));
    }
}
