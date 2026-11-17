import type { PageResult } from '../types/api'
import type { ContactEmployee, ContactQuery, DepartmentNode, Employee, EmployeeQuery } from '../types/organization'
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

/* -------------------------------------------------------------------------- */
/* 组织通讯录（`organization-contacts-v1.md`）                                  */
/* -------------------------------------------------------------------------- */

/**
 * 在职员工分页（通讯录）。
 *
 * ⚠️ **本文件里唯一不写 mock 分支的两个接口**，与 `api/leave.ts`、`api/travel.ts` 同口径。
 * 原因：通讯录是真实组织数据，一旦在接口层塞演示数据，页面上就很难分辨「这是真实同事」
 * 还是「这是编的」。真实模式下直接打真实接口；Mock 模式下同样打真实接口（会 401），
 * 页面进入明确的错误/未接通状态。测试替身只存在于测试文件里。
 */
export function getContacts(query: ContactQuery): Promise<PageResult<ContactEmployee>> {
  return getData('/v1/contacts', { params: query })
}

/** 单个在职员工的通讯录信息。离职或不存在时后端返回 404 */
export function getContact(id: number): Promise<ContactEmployee> {
  return getData(`/v1/contacts/${id}`)
}
