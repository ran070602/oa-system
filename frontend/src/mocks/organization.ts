import type { DepartmentNode, Employee, EmployeeQuery } from '../types/organization'
import type { PageResult } from '../types/api'

export const mockEmployees: Employee[] = [
  employee(1, 'E001', '总部负责人', 'demo.director', 'HQ', '总部', '系统管理员'),
  employee(5, 'E005', '行政专员', undefined, 'HQ', '总部', '行政专员'),
  employee(2, 'E002', '技术部负责人', 'demo.techlead', 'TECH', '技术部', '部门主管'),
  employee(3, 'E003', '技术部员工', 'demo.engineer', 'TECH', '技术部', 'Java 工程师'),
  employee(6, 'E006', '前端工程师', undefined, 'TECH', '技术部', '前端工程师'),
  employee(7, 'E007', '测试工程师', undefined, 'TECH', '技术部', '测试工程师'),
  employee(8, 'E008', '运维工程师', undefined, 'TECH', '技术部', '运维工程师'),
  employee(9, 'E009', '人力资源主管', undefined, 'HR', '人力资源部', '部门主管'),
  employee(10, 'E010', '招聘专员', undefined, 'HR', '人力资源部', '招聘专员'),
  employee(11, 'E011', '薪酬专员', undefined, 'HR', '人力资源部', '薪酬专员'),
  employee(12, 'E012', '财务主管', undefined, 'FIN', '财务部', '部门主管'),
  employee(13, 'E013', '会计', undefined, 'FIN', '财务部', '会计'),
  employee(14, 'E014', '出纳', undefined, 'FIN', '财务部', '出纳'),
  employee(4, 'E004', '筹备部员工', 'demo.unassigned', 'NEW', '筹备部', '筹备专员'),
  employee(15, 'E015', '筹备项目专员', undefined, 'NEW', '筹备部', '项目专员'),
]

export const mockDepartmentTree: DepartmentNode[] = [{
  id: 1, deptCode: 'HQ', code: 'HQ', name: '总部', parentId: null, managerName: '总部负责人', employeeCount: 2,
  children: [
    department(2, 'TECH', '技术部', '技术部负责人', 5),
    department(3, 'HR', '人力资源部', '人力资源主管', 3),
    department(4, 'FIN', '财务部', '财务主管', 3),
    department(5, 'NEW', '筹备部', undefined, 2),
  ],
}]

export async function mockEmployeePage(query: EmployeeQuery): Promise<PageResult<Employee>> {
  await delay()
  const records = mockEmployees.filter((item) =>
    (!query.name || item.name.includes(query.name)) &&
    (!query.departmentCode || item.departmentCode === query.departmentCode),
  )
  const start = (query.page - 1) * query.size
  return { page: query.page, size: query.size, total: records.length, records: records.slice(start, start + query.size) }
}

export async function mockEmployeeDetail(id: number) {
  await delay()
  const result = mockEmployees.find((item) => item.id === id)
  if (!result) throw new Error('未找到员工')
  return structuredClone(result)
}

function employee(id: number, employeeNo: string, name: string, loginName: string | undefined, departmentCode: string, departmentName: string, positionName: string): Employee {
  return { id, employeeNo, name, loginName, departmentCode, departmentName, positionName, employmentStatus: 'ACTIVE' }
}

// deptCode 是真实接口的字段名；code 是旧字段名，保留只为让未迁移的存量页面（DepartmentView / EmployeeView）在 Mock 模式下仍可用。
function department(id: number, deptCode: string, name: string, managerName: string | undefined, employeeCount: number): DepartmentNode {
  return { id, deptCode, code: deptCode, name, parentId: 1, parentName: '总部', managerName, employeeCount }
}

function delay() {
  return new Promise((resolve) => setTimeout(resolve, 100))
}
