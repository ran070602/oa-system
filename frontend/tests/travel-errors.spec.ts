import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/api/http'
import { classifyTravelError } from '../src/utils/travel'

/**
 * 出差 / 差旅报销的错误分类。
 *
 * 2026-11 的审批路径规则（`docs/api/approval-routing-rules-2026-11.md`）给这两类业务
 * 新增了两个 422：
 * - `APPLICANT_APPROVAL_UNSUPPORTED`：总部负责人本人申请；
 * - `APPROVER_UNAVAILABLE`：必要审批人缺失/失效/缺少办理权限（含财务复核人不可用）。
 *
 * 它们必须有自己的标题：落到通用的 422 分支会显示成「无法确定审批人」，
 * 而「总部负责人本人申请不支持」根本不是"查不到审批人"，那样提示会误导用户。
 */
describe('出差 / 报销 · 审批路径相关的错误码', () => {
  it('APPLICANT_APPROVAL_UNSUPPORTED → 说明该情形不支持，并保留已填内容', () => {
    const info = classifyTravelError(new ApiError('总部负责人本人申请暂不支持提交', 422, 'APPLICANT_APPROVAL_UNSUPPORTED'))

    expect(info.scope).toBe('server')
    expect(info.title).toBe('该情形暂不支持')
    expect(info.detail).toContain('总部负责人本人申请暂不支持提交')
    // 不能是通用 422 的标题
    expect(info.title).not.toBe('无法确定审批人')
  })

  it('APPROVER_UNAVAILABLE → 说明没有可用审批人（例如财务复核人缺少办理权限）', () => {
    const info = classifyTravelError(new ApiError('缺少可用的财务复核人', 422, 'APPROVER_UNAVAILABLE'))

    expect(info.scope).toBe('server')
    expect(info.title).toBe('无法确定有效审批人')
    expect(info.detail).toContain('缺少可用的财务复核人')
  })

  it('其它 422 / 未识别 code 仍然如实回显服务端原话，不吞错', () => {
    const generic = classifyTravelError(new ApiError('组织链路缺少必要审批人', 422, 'SOMETHING_ELSE'))
    expect(generic.detail).toContain('组织链路缺少必要审批人')

    const unknown = classifyTravelError(new ApiError('奇怪的问题', 418, 'TEAPOT'))
    expect(unknown.detail).toContain('奇怪的问题')
  })

  it('网络层失败仍然是网络类提示，不会被审批相关分支误伤', () => {
    const info = classifyTravelError(new ApiError('无法连接服务器'))
    expect(info.scope).toBe('network')
  })
})
