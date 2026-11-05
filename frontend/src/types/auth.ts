export type UserRole = 'EMPLOYEE' | 'APPROVER' | 'SYSTEM_ADMIN'

export interface LoginRequest {
  loginName: string
  password: string
}

export interface LoginResult {
  accessToken: string
  tokenType: 'Bearer' | string
  expiresIn: number
}

export interface CurrentUser {
  userId: number
  employeeId: number
  employeeNo: string
  name: string
  departmentCode: string
  departmentName: string
  positionName: string
  roles: UserRole[]
  permissions: string[]
}
