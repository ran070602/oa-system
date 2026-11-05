package com.oa.modules.organization.application;

public interface EmployeeDirectory {
    record Employee(long id, String employeeNo, String name, String departmentCode,
                    String departmentName, String positionName) {}

    Employee findActive(long userId);
}
