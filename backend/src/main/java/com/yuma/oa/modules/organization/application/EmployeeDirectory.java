package com.yuma.oa.modules.organization.application;

import java.time.LocalDate;

public interface EmployeeDirectory {
    record Employee(long id, String employeeNo, String name, String departmentCode,
                    String departmentName, String positionName) {}

    Employee findActive(long userId);

    record Profile(String employeeNo, String name, String phone, String email, String departmentCode,
                   String departmentName, String positionName, String directManagerEmployeeNo,
                   String directManagerName, LocalDate hireDate) {}

    Profile findActiveProfile(long userId);
}
