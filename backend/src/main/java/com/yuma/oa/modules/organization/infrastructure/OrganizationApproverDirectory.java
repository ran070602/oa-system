package com.yuma.oa.modules.organization.infrastructure;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.organization.application.ApproverDirectory;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

@Repository
@org.springframework.context.annotation.Profile("!test & !auth-only & !flowable-test")
@RequiredArgsConstructor
public class OrganizationApproverDirectory implements ApproverDirectory {
    private final LeaveApproverMapper mapper;
    private final ApprovalRoutingProperties properties;

    @Override
    public List<Approver> resolveLeaveApprovers(long applicantId, long durationHours) {
        return resolveApprovers(applicantId, ApprovalType.LEAVE);
    }

    @Override
    public Approver resolveImmediateApprover(long applicantId) {
        return resolveApprovers(applicantId, ApprovalType.LEAVE).getFirst();
    }

    @Override
    public List<Approver> resolveApprovers(long applicantId, ApprovalType type) {
        var hierarchy = hierarchy(applicantId);
        var rootId = hierarchy.getLast().managerId();
        if (rootId != null && rootId == applicantId) {
            throw new BusinessException(ErrorCode.APPLICANT_APPROVAL_UNSUPPORTED);
        }
        // 未设置负责人或负责人本人申请时向上寻找；已指定但失效的负责人不能静默替换。
        Approver first = null;
        for (var department : hierarchy) {
            if (department.managerId() != null && department.managerId() != applicantId) {
                first = validManager(department.managerId(), applicantId);
                break;
            }
        }
        if (first == null) throw unavailable();
        var result = new ArrayList<Approver>();
        result.add(first);
        switch (type) {
            case LEAVE, OVERTIME -> { }
            case BUSINESS_TRIP -> addDistinct(result, validManager(rootId, applicantId));
            case TRAVEL_EXPENSE, EXPENSE -> result.add(financeReviewer(applicantId, first));
            case REGULARIZATION, RESIGNATION -> {
                var hr = mapper.departmentByCode("HR");
                if (hr == null || hr.managerId() == null) throw unavailable();
                // 人事负责人本人只经总部；人事负责人已在一级时改由总部复核。
                if (hr.managerId() == applicantId || hr.managerId() == first.employeeId()) {
                    addDistinct(result, validManager(rootId, applicantId));
                } else {
                    addDistinct(result, validManager(hr.managerId(), applicantId));
                }
            }
        }
        return List.copyOf(result);
    }

    private Approver financeReviewer(long applicantId, Approver first) {
        var finance = mapper.departmentByCode("FIN");
        if (finance == null || finance.managerId() == null) throw unavailable();
        if (finance.managerId() != applicantId && finance.managerId() != first.employeeId()) {
            return validManager(finance.managerId(), applicantId);
        }
        for (var employeeNo : properties.getFinanceAlternateEmployeeNos()) {
            Long id = mapper.employeeInDepartment(employeeNo, finance.id());
            if (id == null) throw unavailable();
            if (id != applicantId && id != first.employeeId()) return validManager(id, applicantId);
        }
        throw unavailable();
    }

    private List<LeaveApproverMapper.Department> hierarchy(long applicantId) {
        var departmentId = mapper.departmentId(applicantId);
        var path = new ArrayList<LeaveApproverMapper.Department>();
        var visited = new HashSet<Long>();
        while (departmentId != null) {
            if (!visited.add(departmentId)) throw unavailable();
            var department = mapper.department(departmentId);
            if (department == null) throw unavailable();
            path.add(department);
            departmentId = department.parentId();
        }
        if (path.isEmpty()) throw unavailable();
        return path;
    }

    private void addDistinct(List<Approver> result, Approver person) {
        if (result.stream().noneMatch(a -> a.employeeId() == person.employeeId())) result.add(person);
    }

    private Approver validManager(Long id, long applicantId) {
        if (id == null || id == applicantId) throw unavailable();
        var person = mapper.employee(id);
        if (person == null || !person.active()) throw unavailable();
        return new Approver(person.id(), person.employeeNo(), person.name());
    }

    private BusinessException unavailable() { return new BusinessException(ErrorCode.APPROVER_UNAVAILABLE); }
}
