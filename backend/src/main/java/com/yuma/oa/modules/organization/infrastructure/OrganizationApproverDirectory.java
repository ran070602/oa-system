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

    /** 按 72 小时阈值决定是否追加总部审批人。 */
    @Override
    public List<Approver> resolveLeaveApprovers(long applicantId, long durationHours) {
        return resolve(applicantId, durationHours >= 72);
    }

    /** 依据组织层级为单级审批选取负责人。 */
    @Override
    public Approver resolveImmediateApprover(long applicantId) {
        return resolve(applicantId, false).getFirst();
    }

    /** 沿部门树查找有效负责人并检查自审和组织环路。 */
    private List<Approver> resolve(long applicantId, boolean includeRoot) {
        Long departmentId = mapper.departmentId(applicantId);
        if (departmentId == null) throw new BusinessException(ErrorCode.APPROVER_UNAVAILABLE);
        var department = mapper.department(departmentId);
        if (department == null) throw new BusinessException(ErrorCode.APPROVER_UNAVAILABLE);
        var current = department;
        var visited = new HashSet<Long>();
        while (true) {
            if (!visited.add(current.id())) throw new BusinessException(ErrorCode.APPROVER_UNAVAILABLE);
            if (current.parentId() == null) break;
            current = mapper.department(current.parentId());
            if (current == null) throw new BusinessException(ErrorCode.APPROVER_UNAVAILABLE);
        }
        Long rootManagerId = current.managerId();
        if (rootManagerId != null && rootManagerId == applicantId) throw new BusinessException(ErrorCode.APPLICANT_APPROVAL_UNSUPPORTED);
        boolean applicantManagesDepartment = department.managerId() != null && department.managerId() == applicantId;
        var approvers = new ArrayList<Approver>();
        if (!applicantManagesDepartment) approvers.add(validManager(department.managerId(), applicantId));
        if (applicantManagesDepartment || includeRoot) {
            var root = validManager(rootManagerId, applicantId);
            if (approvers.stream().noneMatch(person -> person.employeeId() == root.employeeId())) {
                approvers.add(root);
            }
        }
        return List.copyOf(approvers);
    }

    /** 校验负责人存在、在职且与申请人不同。 */
    private Approver validManager(Long id, long applicantId) {
        if (id == null || id == applicantId) throw new BusinessException(ErrorCode.APPROVER_UNAVAILABLE);
        var person = mapper.employee(id);
        if (person == null || !person.active()) throw new BusinessException(ErrorCode.APPROVER_UNAVAILABLE);
        return new Approver(person.id(), person.employeeNo(), person.name());
    }
}
