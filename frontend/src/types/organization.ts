export interface DepartmentNode {
  id: number
  code: string
  name: string
  parentId: number | null
  parentName?: string
  managerName?: string
  employeeCount?: number
  children?: DepartmentNode[]
}

export interface Employee {
  id: number
  employeeNo: string
  name: string
  loginName?: string
  departmentCode: string
  departmentName: string
  positionName: string
  employmentStatus: 'ACTIVE' | 'INACTIVE'
}

export interface EmployeeQuery {
  page: number
  size: number
  name?: string
  departmentCode?: string
}
