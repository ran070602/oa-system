/**
 * 部门树节点（`GET /v1/departments/tree`）。
 *
 * ⚠️ **真实接口的部门编码字段是 `deptCode`**（后端 `OrganizationController.Department.deptCode`），
 * 并且真实接口**不返回 `employeeCount`** —— 人数只有 Mock 演示数据才有，消费方须按可空处理。
 *
 * 旧字段名 `code` 之所以还留着，是因为两个**尚未迁移的存量 Element Plus 页面**
 * （`DepartmentView.vue` 的「部门编码」、`EmployeeView.vue` 的部门下拉）仍在读它；
 * 直接改名会连带改动那两个不在本任务范围内的页面。新代码一律用 `deptCode`。
 */
export interface DepartmentNode {
  id: number
  /** 真实接口字段：部门编码 */
  deptCode?: string
  /**
   * ⚠️ 旧字段名，真实接口不返回（真实模式下取到 `undefined`）。
   * 存量页面在用，待其迁移到 Ant Design Vue 时与 `deptCode` 合并删除。
   */
  code: string
  name: string
  parentId: number | null
  parentName?: string
  managerEmployeeNo?: string
  managerName?: string
  /** 仅 Mock 演示数据提供；真实接口不返回，消费方需按可空处理 */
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

/**
 * 组织通讯录员工（`organization-contacts-v1.md`）。
 *
 * 与员工管理接口的 `Employee` 是**两套字段**，不要混用：
 * - 这里**没有** `loginName` / `employmentStatus`，也**没有**角色信息（契约明确不返回登录账号与角色）；
 * - 这里**多了** `phone` / `email`，未填写时为 `null`，由前端显示「未填写」；
 * - 只返回**在职**员工，离职或不存在查询详情时是 404。
 */
export interface ContactEmployee {
  id: number
  employeeNo: string
  name: string
  departmentCode: string
  departmentName: string
  /** 未设置岗位时为 null */
  positionName: string | null
  /** 未填写联系方式时为 null */
  phone: string | null
  email: string | null
}

/**
 * 通讯录查询参数。
 * - `departmentCode` 省略表示全公司；指定部门**只含直属员工**（不含子部门）；
 * - `search` 匹配**姓名或工号**（注意不是员工管理接口的 `name`）。
 */
export interface ContactQuery {
  page: number
  size: number
  departmentCode?: string
  search?: string
}
