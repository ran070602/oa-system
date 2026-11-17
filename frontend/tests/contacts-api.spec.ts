import { beforeEach, describe, expect, it } from 'vitest'
import type { InternalAxiosRequestConfig } from 'axios'
import { getContact, getContacts } from '../src/api/organization'
import { setAccessToken, http } from '../src/api/http'

/**
 * 通讯录接口层的契约测试（`docs/api/organization-contacts-v1.md`）。
 *
 * 用 **axios adapter 替身**断言前端发出的路径与查询参数严格符合契约；
 * 替身只存在于测试文件里 —— `api/organization.ts` 里通讯录这两个函数**没有 mock 分支**。
 */
function captureAdapter(reply: (config: InternalAxiosRequestConfig) => unknown) {
  const seen: Array<{ method?: string; url?: string; params?: unknown; data?: unknown }> = []
  http.defaults.adapter = async (config) => {
    seen.push({
      method: config.method,
      url: config.url,
      params: config.params,
      data: typeof config.data === 'string' ? JSON.parse(config.data) : config.data,
    })
    return { data: reply(config), status: 200, statusText: 'OK', headers: {}, config }
  }
  return seen
}

function ok<T>(data: T) {
  return { code: 'OK', message: '成功', data }
}

const EMPTY_PAGE = { page: 1, size: 20, total: 0, records: [] }

describe('通讯录接口层（按契约发请求）', () => {
  beforeEach(() => {
    setAccessToken('test-token')
  })

  it('在职员工列表：GET /v1/contacts', async () => {
    const seen = captureAdapter(() => ok(EMPTY_PAGE))

    await getContacts({ page: 1, size: 20 })

    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('get')
    expect(seen[0].url).toBe('/v1/contacts')
    expect(seen[0].params).toEqual({ page: 1, size: 20 })
  })

  it('列表过滤：部门用 departmentCode、搜索用 search（匹配姓名或工号）', async () => {
    const seen = captureAdapter(() => ok(EMPTY_PAGE))

    await getContacts({ page: 2, size: 50, departmentCode: 'TECH', search: 'E003' })

    // 契约：search 而不是员工管理接口的 name；departmentCode 表示只看该部门直属员工
    expect(seen[0].params).toEqual({ page: 2, size: 50, departmentCode: 'TECH', search: 'E003' })
    expect(seen[0].params).not.toHaveProperty('name')
  })

  it('未指定部门 / 搜索时仍带上分页参数，但不带空字符串', async () => {
    const seen = captureAdapter(() => ok(EMPTY_PAGE))

    await getContacts({ page: 1, size: 20, departmentCode: undefined, search: undefined })

    expect(seen[0].params).toEqual({ page: 1, size: 20 })
  })

  it('员工详情：GET /v1/contacts/{id}，路径参数是数字 id', async () => {
    const seen = captureAdapter(() =>
      ok({
        id: 7,
        employeeNo: 'E003',
        name: '技术部员工',
        departmentCode: 'TECH',
        departmentName: '技术部',
        positionName: '工程师',
        phone: '13800000000',
        email: 'e003@example.com',
      }),
    )

    const contact = await getContact(7)

    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('get')
    expect(seen[0].url).toBe('/v1/contacts/7')
    expect(contact.employeeNo).toBe('E003')
    expect(contact.phone).toBe('13800000000')
  })

  it('可选字段为 null 时原样返回（由页面显示「未填写」，接口层不做兜底编造）', async () => {
    captureAdapter(() =>
      ok({
        id: 8,
        employeeNo: 'E004',
        name: '未登记员工',
        departmentCode: 'TECH',
        departmentName: '技术部',
        positionName: null,
        phone: null,
        email: null,
      }),
    )

    const contact = await getContact(8)

    expect(contact.positionName).toBeNull()
    expect(contact.phone).toBeNull()
    expect(contact.email).toBeNull()
  })

  it('详情 404（离职或不存在）原样抛出，由页面决定怎么提示', async () => {
    http.defaults.adapter = async (config) => {
      const error = new Error('Not Found') as Error & {
        config: unknown
        response: unknown
        isAxiosError: boolean
      }
      error.isAxiosError = true
      error.config = config
      error.response = {
        status: 404,
        statusText: 'Not Found',
        headers: {},
        config,
        data: { code: 'NOT_FOUND', message: '不存在', data: null },
      }
      throw error
    }

    await expect(getContact(999)).rejects.toMatchObject({ status: 404 })
  })
})
