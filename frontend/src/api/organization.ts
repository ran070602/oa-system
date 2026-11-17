import type { PageResult } from '../types/api'
import type {
  ContactEmployee,
  ContactQuery,
  DepartmentNode,
  Employee,
  EmployeeQuery,
} from '../types/organization'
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

/* -------------------------------------------------------------------------- */
/* 组织通讯录（`organization-contacts-v1.md`）                                  */
/* -------------------------------------------------------------------------- */

/**
 * 在职员工分页（通讯录）。
 *
 * 与 `api/leave.ts`、`api/travel.ts` 同口径：接口层不放演示数据，
 * 通讯录是真实组织数据，一旦在这里塞演示数据，页面上就很难分辨
 * 「这是真实同事」还是「这是编的」。测试替身只存在于测试文件里。
 */
export function getContacts(query: ContactQuery): Promise<PageResult<ContactEmployee>> {
  return getData('/v1/contacts', { params: query })
}

/** 单个在职员工的通讯录信息。离职或不存在时后端返回 404 */
export function getContact(id: number): Promise<ContactEmployee> {
  return getData(`/v1/contacts/${id}`)
}
