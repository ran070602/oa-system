import type { CurrentUser } from '../types/auth'

export interface DemoAccount {
  employeeNo: 'E001' | 'E002' | 'E003'
  loginName: string
  label: string
}

export const demoAccounts: DemoAccount[] = [
  { employeeNo: 'E003', loginName: 'demo.engineer', label: '普通员工' },
  { employeeNo: 'E002', loginName: 'demo.techlead', label: '技术部负责人' },
  { employeeNo: 'E001', loginName: 'demo.director', label: '系统管理员' },
]

export const mockUsers: Record<string, CurrentUser> = {
  'demo.engineer': {
    userId: 3, employeeId: 3, employeeNo: 'E003', name: '技术部员工',
    departmentCode: 'TECH', departmentName: '技术部', positionName: '工程师',
    roles: ['EMPLOYEE'], permissions: ['leave:apply'],
  },
  'demo.techlead': {
    userId: 2, employeeId: 2, employeeNo: 'E002', name: '技术部负责人',
    departmentCode: 'TECH', departmentName: '技术部', positionName: '部门主管',
    roles: ['EMPLOYEE', 'APPROVER'], permissions: ['leave:apply', 'approval:handle'],
  },
  'demo.director': {
    userId: 1, employeeId: 1, employeeNo: 'E001', name: '总部负责人',
    departmentCode: 'HQ', departmentName: '总部', positionName: '系统管理员',
    roles: ['EMPLOYEE', 'APPROVER', 'SYSTEM_ADMIN'],
    permissions: ['leave:apply', 'approval:handle', 'organization:read'],
  },
}
