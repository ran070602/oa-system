import type { PageResult } from '../types/api'
import type { DepartmentNode, Employee, EmployeeQuery } from '../types/organization'
import { runtime } from '../utils/runtime'
import { getData } from './http'
import { mockDepartmentTree, mockEmployeeDetail, mockEmployeePage } from '../mocks/organization'

export function getDepartmentTree(): Promise<DepartmentNode[]> {
  return runtime.apiMode === 'mock'
    ? Promise.resolve(structuredClone(mockDepartmentTree))
    : getData('/v1/departments/tree')
}

export function getEmployees(query: EmployeeQuery): Promise<PageResult<Employee>> {
  return runtime.apiMode === 'mock'
    ? mockEmployeePage(query)
    : getData('/v1/employees', { params: query })
}

export function getEmployee(id: number): Promise<Employee> {
  return runtime.apiMode === 'mock'
    ? mockEmployeeDetail(id)
    : getData(`/v1/employees/${id}`)
}
