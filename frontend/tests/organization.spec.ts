import { describe, expect, it } from 'vitest'
import { mockDepartmentTree, mockEmployees, mockEmployeePage } from '../src/mocks/organization'

describe('organization mocks', () => {
  it('包含约定的 15 人和部门人数', () => {
    expect(mockEmployees).toHaveLength(15)
    const counts = Object.fromEntries(['HQ', 'TECH', 'HR', 'FIN', 'NEW'].map((code) => [code, mockEmployees.filter((item) => item.departmentCode === code).length]))
    expect(counts).toEqual({ HQ: 2, TECH: 5, HR: 3, FIN: 3, NEW: 2 })
    expect(mockDepartmentTree[0].children).toHaveLength(4)
  })

  it('支持姓名、部门筛选和分页', async () => {
    const page = await mockEmployeePage({ page: 1, size: 10, name: '工程师', departmentCode: 'TECH' })
    expect(page.total).toBe(3)
    expect(page.records.every((item) => item.departmentCode === 'TECH')).toBe(true)
  })
})
