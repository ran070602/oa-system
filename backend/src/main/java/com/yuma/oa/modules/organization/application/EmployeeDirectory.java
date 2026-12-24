package com.yuma.oa.modules.organization.application;

import java.time.LocalDate;

public interface EmployeeDirectory {
    record Employee(long id, String employeeNo, String name, String departmentCode,
                    String departmentName, String positionName) {}

    /** 按账号查找仍可使用系统的员工。 */
    Employee findActive(long userId);

    record Profile(String employeeNo, String name, String phone, String email, String departmentCode,
                   String departmentName, String positionName, String directManagerEmployeeNo,
                   String directManagerName, LocalDate hireDate) {}

    /** 查找当前有效员工的个人资料。 */
    Profile findActiveProfile(long userId);
}
