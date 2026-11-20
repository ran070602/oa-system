package com.yuma.oa.modules.organization.infrastructure;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class OrganizationApproverDirectoryTest {
    @Test void resolvesThresholdAndManagerApplication() {
        var mapper = mock(LeaveApproverMapper.class);
        when(mapper.departmentId(3)).thenReturn(2L);
        when(mapper.departmentId(2)).thenReturn(2L);
        when(mapper.department(2)).thenReturn(new LeaveApproverMapper.Department(2, 1L, 2L));
        when(mapper.department(1)).thenReturn(new LeaveApproverMapper.Department(1, null, 1L));
        when(mapper.employee(2)).thenReturn(new LeaveApproverMapper.Employee(2, "E002", "技术负责人", true));
        when(mapper.employee(1)).thenReturn(new LeaveApproverMapper.Employee(1, "E001", "总部负责人", true));
        var directory = new OrganizationApproverDirectory(mapper);
        assertThat(directory.resolveLeaveApprovers(3, 71)).extracting(a -> a.employeeId()).containsExactly(2L);
        assertThat(directory.resolveLeaveApprovers(3, 72)).extracting(a -> a.employeeId()).containsExactly(2L, 1L);
        assertThat(directory.resolveLeaveApprovers(2, 72)).extracting(a -> a.employeeId()).containsExactly(1L);
        when(mapper.departmentId(5)).thenReturn(1L);
        assertThat(directory.resolveLeaveApprovers(5, 72)).extracting(a -> a.employeeId()).containsExactly(1L);
    }

    @Test void rejectsInvalidManagerAndCircularHierarchy() {
        var mapper = mock(LeaveApproverMapper.class);
        when(mapper.departmentId(3)).thenReturn(2L);
        when(mapper.department(2)).thenReturn(new LeaveApproverMapper.Department(2, 1L, 2L));
        when(mapper.department(1)).thenReturn(new LeaveApproverMapper.Department(1, null, 1L));
        when(mapper.employee(2)).thenReturn(new LeaveApproverMapper.Employee(2, "E002", "负责人", false));
        var directory = new OrganizationApproverDirectory(mapper);
        assertThatThrownBy(() -> directory.resolveLeaveApprovers(3, 1)).isInstanceOfSatisfying(BusinessException.class, failure -> assertThat(failure.errorCode()).isEqualTo(ErrorCode.APPROVER_UNAVAILABLE));
        verify(mapper, never()).employee(1);
        when(mapper.department(2)).thenReturn(new LeaveApproverMapper.Department(2, 1L, null));
        assertThatThrownBy(() -> directory.resolveLeaveApprovers(3, 1)).isInstanceOfSatisfying(BusinessException.class, failure -> assertThat(failure.errorCode()).isEqualTo(ErrorCode.APPROVER_UNAVAILABLE));
        verify(mapper, never()).employee(1);
        when(mapper.department(2)).thenReturn(new LeaveApproverMapper.Department(2, 1L, 2L));
        when(mapper.department(1)).thenReturn(new LeaveApproverMapper.Department(1, 2L, 1L));
        assertThatThrownBy(() -> directory.resolveLeaveApprovers(3, 1)).isInstanceOfSatisfying(BusinessException.class, failure -> assertThat(failure.errorCode()).isEqualTo(ErrorCode.APPROVER_UNAVAILABLE));
    }
}
