package com.yuma.oa.modules.organization.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.modules.organization.infrastructure.ContactDirectoryMapper;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@Profile("!flowable-test")
@RequestMapping("/api/v1/contacts")
@RequiredArgsConstructor
@Validated
public class ContactDirectoryController {
    private final ContactDirectoryMapper mapper;

    /** 按部门和搜索词分页查询通讯录。 */
    @GetMapping
    public ApiResponse<PageResult<ContactDirectoryMapper.Contact>> list(
            @RequestParam(defaultValue = "1") @Min(1) long page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size,
            @RequestParam(required = false) @Size(max = 64) String departmentCode,
            @RequestParam(required = false) @Size(max = 100) String search) {
        long offset;
        try { offset = Math.multiplyExact(page - 1, size); }
        catch (ArithmeticException e) { throw new ResponseStatusException(HttpStatus.BAD_REQUEST); }
        return ApiResponse.success(new PageResult<>(page, size, mapper.count(departmentCode, search),
                mapper.list(departmentCode, search, size, offset)));
    }

    /** 查询指定员工的通讯录详情。 */
    @GetMapping("/{id}")
    public ApiResponse<ContactDirectoryMapper.Contact> detail(@PathVariable long id) {
        var contact = mapper.find(id);
        if (contact == null) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return ApiResponse.success(contact);
    }
}
