import type { PageResult } from '../types/api'
import type { DepartmentNode, Employee, EmployeeQuery } from '../types/organization'
import { getData } from './http'

export function getDepartmentTree(): Promise<DepartmentNode[]> {
  return getData('/v1/departments/tree')
}

export function getEmployees(query: EmployeeQuery): Promise<PageResult<Employee>> {
  return getData('/v1/employees', { params: query })
}

export function getEmployee(id: number): Promise<Employee> {
  return getData(`/v1/employees/${id}`)
}
