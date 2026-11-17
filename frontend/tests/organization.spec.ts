import { beforeEach, describe, expect, it } from 'vitest'
import type { InternalAxiosRequestConfig } from 'axios'
import { getDepartmentTree, getEmployee, getEmployees } from '../src/api/organization'
import { http, setAccessToken } from '../src/api/http'

/**
 * 组织查询接口层的契约测试。
 *
 * 这里用 **axios adapter 替身**（替身只存在于测试文件里，产品代码没有 Mock 分支），
 * 断言部门树、员工列表、员工详情确实按真实路径发请求 —— 删掉 Mock 分支后，
 * 这三个调用只有真实 HTTP 一条通路。
 */
function captureAdapter(reply: (config: InternalAxiosRequestConfig) => unknown) {
  const seen: Array<{ method?: string; url?: string; params?: unknown }> = []
  http.defaults.adapter = async (config) => {
    seen.push({ method: config.method, url: config.url, params: config.params })
    return { data: reply(config), status: 200, statusText: 'OK', headers: {}, config }
  }
  return seen
}

function ok<T>(data: T) {
  return { code: 'OK', message: '成功', data }
}

describe('组织查询接口层（按契约发请求）', () => {
  beforeEach(() => {
    setAccessToken('test-token')
  })

  it('部门树：GET /v1/departments/tree', async () => {
    const seen = captureAdapter(() => ok([{ id: 1, code: 'HQ', name: '总部', parentId: null }]))

    const tree = await getDepartmentTree()

    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ method: 'get', url: '/v1/departments/tree' })
    expect(tree).toEqual([{ id: 1, code: 'HQ', name: '总部', parentId: null }])
  })

  it('员工列表：GET /v1/employees，姓名与部门作为查询参数', async () => {
    const seen = captureAdapter(() => ok({ page: 1, size: 10, total: 0, records: [] }))

    const page = await getEmployees({ page: 1, size: 10, name: '工程师', departmentCode: 'TECH' })

    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({
      method: 'get',
      url: '/v1/employees',
      params: { page: 1, size: 10, name: '工程师', departmentCode: 'TECH' },
    })
    expect(page.total).toBe(0)
  })

  it('员工详情：GET /v1/employees/{id}', async () => {
    const seen = captureAdapter(() => ok({ id: 3, employeeNo: 'E003', name: '技术部员工' }))

    const employee = await getEmployee(3)

    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({ method: 'get', url: '/v1/employees/3' })
    expect(employee.employeeNo).toBe('E003')
  })
})
