import { beforeEach, describe, expect, it } from 'vitest'
import type { InternalAxiosRequestConfig } from 'axios'
import {
  completeApprovalTask,
  getLeaveDetail,
  getMyDoneTasks,
  getMyLeaveApplications,
  getMyTodoTasks,
  previewLeave,
  submitLeave,
  withdrawLeaveApplication,
} from '../src/api/leave'
import { setAccessToken, http } from '../src/api/http'

/**
 * 请假接口层的契约测试。
 *
 * 这里用 **axios adapter 替身**（测试替身只存在于测试文件里，产品代码没有 mock 分支），
 * 断言前端发出的路径、方法、查询参数与请求体严格符合
 * `docs/api/请假审批V1接口契约.md` 的提案。后端尚未实现，所以这是“按契约发请求”的证明，
 * 不代表接口已可用。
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

describe('请假接口层（按契约发请求）', () => {
  beforeEach(() => {
    setAccessToken('test-token')
  })

  it('提交请假：POST /v1/leave-applications，请求体含五字段（含幂等键）', async () => {
    const seen = captureAdapter(() => ok({ applicationId: '1001', submittedAt: '2026-11-10T09:00:00+08:00' }))

    const receipt = await submitLeave({
      leaveType: 'PERSONAL',
      startTime: '2026-11-10T09:00:00+08:00',
      endTime: '2026-11-10T12:00:00+08:00',
      reason: '家里有事',
      requestId: '11111111-1111-4111-8111-111111111111',
    })

    expect(seen).toHaveLength(1)
    expect(seen[0].method).toBe('post')
    expect(seen[0].url).toBe('/v1/leave-applications')
    expect(seen[0].data).toEqual({
      leaveType: 'PERSONAL',
      startTime: '2026-11-10T09:00:00+08:00',
      endTime: '2026-11-10T12:00:00+08:00',
      reason: '家里有事',
      requestId: '11111111-1111-4111-8111-111111111111',
    })
    expect(receipt.applicationId).toBe('1001')
  })

  it('预计路径：POST /v1/leave-applications/preview，只发三个字段（不创建申请）', async () => {
    const seen = captureAdapter(() => ok({ durationHours: 3, estimatedNodes: [{ nodeName: '部门负责人审批', assigneeName: null }] }))

    const result = await previewLeave({
      leaveType: 'SICK',
      startTime: '2026-11-10T09:00:00+08:00',
      endTime: '2026-11-10T12:00:00+08:00',
    })

    expect(seen[0].method).toBe('post')
    expect(seen[0].url).toBe('/v1/leave-applications/preview')
    expect(seen[0].data).toEqual({
      leaveType: 'SICK',
      startTime: '2026-11-10T09:00:00+08:00',
      endTime: '2026-11-10T12:00:00+08:00',
    })
    expect(result.durationHours).toBe(3)
    expect(result.estimatedNodes[0].nodeName).toBe('部门负责人审批')
  })

  it('我的申请：GET /v1/leave-applications，带 page/size', async () => {
    const seen = captureAdapter(() => ok({ page: 1, size: 10, total: 0, records: [] }))

    const page = await getMyLeaveApplications({ page: 1, size: 10 })

    expect(seen[0].method).toBe('get')
    expect(seen[0].url).toBe('/v1/leave-applications')
    expect(seen[0].params).toEqual({ page: 1, size: 10 })
    expect(page.total).toBe(0)
  })

  it('待我处理：GET /v1/approval-tasks，scope=todo，行内含 taskId 与 applicationId', async () => {
    const seen = captureAdapter(() =>
      ok({
        page: 1,
        size: 10,
        total: 1,
        records: [
          {
            applicationId: '1001',
            taskId: 'task-9',
            businessType: 'leave',
            leaveType: 'ANNUAL',
            applicantId: '3',
            applicantName: '技术部员工',
            departmentName: '技术部',
            startTime: '2026-11-10T09:00:00+08:00',
            endTime: '2026-11-10T12:00:00+08:00',
            durationHours: 3,
            status: 'PENDING',
            submittedAt: '2026-11-09T18:00:00+08:00',
            taskCreatedAt: '2026-11-09T18:00:00+08:00',
            currentNode: null,
            allowedActions: ['APPROVE', 'REJECT'],
          },
        ],
      }),
    )

    const page = await getMyTodoTasks({ page: 1, size: 10 })

    expect(seen[0].url).toBe('/v1/approval-tasks')
    expect(seen[0].params).toEqual({ page: 1, size: 10, scope: 'todo' })
    // applicationId（查详情）与 taskId（办理）必须同时存在且互不替代
    expect(page.records[0].applicationId).toBe('1001')
    expect(page.records[0].taskId).toBe('task-9')
  })

  it('后端未实现时（404）错误会带上状态码，供页面识别为"接口未接通"', async () => {
    http.defaults.adapter = async (config) => {
      const error = new Error('Not Found') as Error & { config: unknown; response: unknown; isAxiosError: boolean }
      error.isAxiosError = true
      error.config = config
      error.response = {
        status: 404,
        statusText: 'Not Found',
        headers: {},
        config,
        data: { code: 'NOT_FOUND', message: '接口不存在', data: null },
      }
      throw error
    }

    await expect(getMyTodoTasks({ page: 1, size: 10 })).rejects.toMatchObject({ status: 404 })
  })
})

describe('第二批接口路径（后端尚未实现，先按契约固定路径）', () => {
  beforeEach(() => setAccessToken('test-token'))

  it('已办：GET /v1/approval-tasks，scope=done', async () => {
    const seen = captureAdapter(() => ok({ page: 1, size: 10, total: 0, records: [] }))
    await getMyDoneTasks({ page: 1, size: 10 })
    expect(seen[0].url).toBe('/v1/approval-tasks')
    expect(seen[0].params).toEqual({ page: 1, size: 10, scope: 'done' })
  })

  it('详情：GET /v1/leave-applications/{applicationId}', async () => {
    const seen = captureAdapter(() => ok({ application: {}, history: [], allowedActions: [] }))
    await getLeaveDetail('15')
    expect(seen[0].method).toBe('get')
    expect(seen[0].url).toBe('/v1/leave-applications/15')
  })

  it('办理：POST /v1/approval-tasks/{taskId}/complete，驳回带意见', async () => {
    const seen = captureAdapter(() => ok(null))
    await completeApprovalTask('task-9', { action: 'REJECT', comment: '材料不齐' })
    expect(seen[0].method).toBe('post')
    expect(seen[0].url).toBe('/v1/approval-tasks/task-9/complete')
    expect(seen[0].data).toEqual({ action: 'REJECT', comment: '材料不齐' })
  })

  it('撤回：POST /v1/leave-applications/{applicationId}/withdraw', async () => {
    const seen = captureAdapter(() => ok(null))
    await withdrawLeaveApplication('15')
    expect(seen[0].method).toBe('post')
    expect(seen[0].url).toBe('/v1/leave-applications/15/withdraw')
  })

  it('未实现时（404）如实抛出，供页面显示「未接通」', async () => {
    http.defaults.adapter = async (config) => {
      const error = new Error('Not Found') as Error & { config: unknown; response: unknown; isAxiosError: boolean }
      error.isAxiosError = true
      error.config = config
      error.response = { status: 404, statusText: 'Not Found', headers: {}, config, data: { code: 'NOT_FOUND', message: '不存在', data: null } }
      throw error
    }
    await expect(getLeaveDetail('15')).rejects.toMatchObject({ status: 404 })
    await expect(getMyDoneTasks({ page: 1, size: 10 })).rejects.toMatchObject({ status: 404 })
  })
})