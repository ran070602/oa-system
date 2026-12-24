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

/**
 * 本人资料（`GET /api/v1/auth/profile`）。
 *
 * 除 `employeeNo` / `name` 外**都可能是 null**：联系方式与入职日期未维护时为 null，
 * 直属负责人未配置或已离职时姓名与工号**同时**为 null。
 * 契约明确禁止用部门负责人或审批人代填，所以 null 一律如实显示「未维护」。
 */
export interface EmployeeProfile {
  employeeNo: string
  name: string
  phone: string | null
  email: string | null
  departmentCode: string | null
  departmentName: string | null
  positionName: string | null
  directManagerEmployeeNo: string | null
  directManagerName: string | null
  /** `YYYY-MM-DD` 日历日期；未维护为 null */
  hireDate: string | null
}

/** 修改本人密码（`POST /api/v1/auth/password`），三项必填 */
export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}
