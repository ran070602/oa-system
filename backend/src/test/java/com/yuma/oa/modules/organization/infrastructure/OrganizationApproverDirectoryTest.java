package com.yuma.oa.modules.organization.infrastructure;

import com.yuma.oa.common.exception.BusinessException;
import com.yuma.oa.common.exception.ErrorCode;
import com.yuma.oa.modules.organization.application.ApproverDirectory.ApprovalType;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

class OrganizationApproverDirectoryTest {
    static Stream<Arguments> matrix() {
        return Stream.of(ApprovalType.values()).flatMap(type -> java.util.stream.IntStream.rangeClosed(2,15)
                .mapToObj(id -> Arguments.of(type,id)));
    }
    private LeaveApproverMapper fixture() {
        var m = mock(LeaveApproverMapper.class);
        var departments = new long[]{0,1,2,2,3,1,2,2,2,4,4,4,5,5,5,3};
        for (int id=1;id<=15;id++) {
            when(m.departmentId(id)).thenReturn(departments[id]);
            when(m.employee(id)).thenReturn(new LeaveApproverMapper.Employee(id,"E%03d".formatted(id),"fixture",true));
        }
        when(m.department(1)).thenReturn(new LeaveApproverMapper.Department(1,null,1L));
        when(m.department(2)).thenReturn(new LeaveApproverMapper.Department(2,1L,2L));
        when(m.department(3)).thenReturn(new LeaveApproverMapper.Department(3,1L,null));
        when(m.department(4)).thenReturn(new LeaveApproverMapper.Department(4,1L,9L));
        when(m.department(5)).thenReturn(new LeaveApproverMapper.Department(5,1L,12L));
        when(m.departmentByCode("HR")).thenReturn(new LeaveApproverMapper.Department(4,1L,9L));
        when(m.departmentByCode("FIN")).thenReturn(new LeaveApproverMapper.Department(5,1L,12L));
        when(m.employeeInDepartment("E013",5)).thenReturn(13L);
        when(m.employeeInDepartment("E014",5)).thenReturn(14L);
        return m;
    }
    @ParameterizedTest @MethodSource("matrix")
    void matchesAllConfirmedEmployeeRoutes(ApprovalType type, int applicant) {
        var directory = new OrganizationApproverDirectory(fixture(),new ApprovalRoutingProperties());
        long first = switch(applicant) {
            case 3,6,7,8 -> 2;
            case 10,11 -> 9;
            case 13,14 -> 12;
            default -> 1;
        };
        Long[] expected = switch(type) {
            case LEAVE, OVERTIME -> new Long[]{first};
            case BUSINESS_TRIP -> first == 1 ? new Long[]{1L} : new Long[]{first,1L};
            case TRAVEL_EXPENSE, EXPENSE -> new Long[]{first, applicant == 13 ? 14L : applicant == 12 || applicant == 14 ? 13L : 12L};
            case REGULARIZATION, RESIGNATION -> applicant == 9 ? new Long[]{1L} : new Long[]{first, first == 9 ? 1L : 9L};
        };
        assertThat(directory.resolveApprovers(applicant,type)).extracting(a -> a.employeeId()).containsExactly(expected);
    }
    @Test void headquartersCannotApplyForAnyTypeAndLeaveIgnoresDuration() {
        var directory = new OrganizationApproverDirectory(fixture(),new ApprovalRoutingProperties());
        for (var type : ApprovalType.values()) assertThatThrownBy(() -> directory.resolveApprovers(1,type))
                .isInstanceOfSatisfying(BusinessException.class,e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.APPLICANT_APPROVAL_UNSUPPORTED));
        for (long hours : new long[]{1,71,72,73,1000}) assertThat(directory.resolveLeaveApprovers(3,hours))
                .extracting(a -> a.employeeId()).containsExactly(2L);
    }
    @Test void invalidAssignedManagerAndBrokenHierarchyFailClosed() {
        var mapper = fixture();
        var directory = new OrganizationApproverDirectory(mapper,new ApprovalRoutingProperties());
        when(mapper.employee(2)).thenReturn(new LeaveApproverMapper.Employee(2,"E002","fixture",false));
        assertThatThrownBy(() -> directory.resolveLeaveApprovers(3,1)).isInstanceOf(BusinessException.class);
        when(mapper.department(1)).thenReturn(new LeaveApproverMapper.Department(1,2L,1L));
        assertThatThrownBy(() -> directory.resolveLeaveApprovers(3,1)).isInstanceOf(BusinessException.class);
        when(mapper.department(1)).thenReturn(null);
        assertThatThrownBy(() -> directory.resolveLeaveApprovers(3,1)).isInstanceOf(BusinessException.class);
    }
    @Test void missingOrInactiveFinanceReviewerFailsWithoutSelfApprovalFallback() {
        var mapper = fixture();
        var directory = new OrganizationApproverDirectory(mapper,new ApprovalRoutingProperties());
        when(mapper.employee(13)).thenReturn(new LeaveApproverMapper.Employee(13,"E013","fixture",false));
        assertThatThrownBy(() -> directory.resolveApprovers(12,ApprovalType.EXPENSE)).isInstanceOf(BusinessException.class);
        when(mapper.employeeInDepartment("E014",5)).thenReturn(null);
        assertThatThrownBy(() -> directory.resolveApprovers(13,ApprovalType.EXPENSE)).isInstanceOf(BusinessException.class);
    }
}
