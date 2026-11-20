package com.yuma.oa.modules.organization.interfaces;

import com.yuma.oa.common.api.ApiResponse;
import com.yuma.oa.common.api.PageResult;
import com.yuma.oa.modules.organization.infrastructure.OrganizationMapper;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@Profile("!flowable-test")
@RequestMapping("/api/v1")
@RequiredArgsConstructor
@Validated
public class OrganizationController {
    private final OrganizationMapper mapper;

    public record Department(long id, String deptCode, String name, Long parentId,
                             String managerEmployeeNo, String managerName,
                             List<Department> children) {}

    /** 构造部门树并检查组织层级完整性。 */
    @GetMapping("/departments/tree")
    public ApiResponse<List<Department>> tree() {
        var nodes = new LinkedHashMap<Long, Department>();
        for (var row : mapper.departments()) {
            nodes.put(row.id(), new Department(row.id(), row.deptCode(), row.name(), row.parentId(),
                    row.managerEmployeeNo(), row.managerName(), new ArrayList<>()));
        }
        var roots = new ArrayList<Department>();
        for (var node : nodes.values()) {
            if (node.parentId() == null) {
                roots.add(node);
            } else {
                var parent = nodes.get(node.parentId());
                if (parent == null || parent == node) {
                    throw new IllegalStateException("Invalid department hierarchy");
                }
                parent.children().add(node);
            }
        }
        for (var node : nodes.values()) {
            var visited = new java.util.HashSet<Long>();
            var cursor = node;
            while (cursor != null && visited.add(cursor.id())) {
                cursor = cursor.parentId() == null ? null : nodes.get(cursor.parentId());
            }
            if (cursor != null) {
                throw new IllegalStateException("Department hierarchy contains a cycle");
            }
        }
        return ApiResponse.success(roots);
    }

    /** 按部门和搜索词分页查询组织员工。 */
    @PreAuthorize("hasAuthority('organization.manage')")
    @GetMapping("/employees")
    public ApiResponse<PageResult<OrganizationMapper.EmployeeRow>> employees(
            @RequestParam(defaultValue = "1") @Min(1) long page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size,
            @RequestParam(required = false) String departmentCode,
            @RequestParam(required = false) @Size(max = 100) String search) {
        long offset;
        try {
            offset = Math.multiplyExact(page - 1, size);
        } catch (ArithmeticException failure) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        return ApiResponse.success(new PageResult<>(page, size, mapper.count(departmentCode, search),
                mapper.employees(departmentCode, search, size, offset)));
    }

    /** 按员工 ID 获取组织查询详情。 */
    @PreAuthorize("hasAuthority('organization.manage')")
    @GetMapping("/employees/{id}")
    public ApiResponse<OrganizationMapper.EmployeeRow> employee(@PathVariable long id) {
        var employee = mapper.employee(id);
        if (employee == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        }
        return ApiResponse.success(employee);
    }
}
