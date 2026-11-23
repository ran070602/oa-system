import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/api/http'
import {
  buildOvertimeRequest,
  buildRegularizationRequest,
  buildResignationRequest,
  classifyStaffError,
  extractStaffFieldErrors,
  overtimeTypeLabel,
  validateOvertimeDraft,
  validateRegularizationDraft,
  validateResignationDraft,
} from '../src/utils/staff-application'

/**
 * 加班 / 转正 / 离职的表单规则与错误分类。
 * 契约：`docs/api/staff-applications-v1.md`（后端 `ff95bd8`）。
 * 这里只断言契约里写明的规则，不替服务端推断审批层级。
 */

const NOW = '2026-11-23T14:00'
const TODAY = '2026-11-23'

describe('加班表单校验', () => {
  it('空表单：四个必填项各自报错', () => {
    const result = validateOvertimeDraft(
      { overtimeType: null, startWall: '', endWall: '', reason: '' },
      NOW,
    )
    expect(result.ok).toBe(false)
    expect(result.errors.overtimeType).toContain('加班类型')
    expect(result.errors.startTime).toContain('请选择开始时间')
    expect(result.errors.endTime).toContain('请选择结束时间')
    expect(result.errors.reason).toContain('加班事由')
  })

  it('非整点被拦下（契约要求分钟、秒、纳秒为 0）', () => {
    const result = validateOvertimeDraft(
      { overtimeType: 'WORKDAY', startWall: '2026-11-24T18:30', endWall: '2026-11-24T21:00', reason: '发布保障' },
      NOW,
    )
    expect(result.errors.startTime).toBe('开始时间必须选整点')
  })

  it('开始时间不能早于当前时间（V1 不允许补提）', () => {
    const result = validateOvertimeDraft(
      { overtimeType: 'WORKDAY', startWall: '2026-11-23T10:00', endWall: '2026-11-24T12:00', reason: '补提' },
      NOW,
    )
    expect(result.errors.startTime).toContain('不能早于当前时间')
    expect(result.errors.startTime).toContain('不支持补提')
  })

  it('结束时间必须晚于开始时间', () => {
    const result = validateOvertimeDraft(
      { overtimeType: 'REST_DAY', startWall: '2026-11-24T21:00', endWall: '2026-11-24T21:00', reason: '值班' },
      NOW,
    )
    expect(result.errors.endTime).toContain('必须晚于开始时间')
  })

  it('合法表单：通过并给出本地的自然小时数（左闭右开）', () => {
    const result = validateOvertimeDraft(
      { overtimeType: 'PUBLIC_HOLIDAY', startWall: '2026-11-24T18:00', endWall: '2026-11-24T21:00', reason: '发布保障' },
      NOW,
    )
    expect(result.ok).toBe(true)
    expect(result.durationHours).toBe(3)
  })

  it('事由按 Unicode 码点计数，超过 500 报错、全空白视为未填', () => {
    const long = validateOvertimeDraft(
      { overtimeType: 'WORKDAY', startWall: '2026-11-24T18:00', endWall: '2026-11-24T19:00', reason: 'x'.repeat(501) },
      NOW,
    )
    expect(long.errors.reason).toContain('最多 500 字')

    const blank = validateOvertimeDraft(
      { overtimeType: 'WORKDAY', startWall: '2026-11-24T18:00', endWall: '2026-11-24T19:00', reason: '   ' },
      NOW,
    )
    expect(blank.errors.reason).toContain('加班事由')
  })
})

describe('转正 / 离职表单校验', () => {
  it('生效日期不能早于今天（服务端还会校验不得早于入职日期）', () => {
    const regularization = validateRegularizationDraft({ effectiveDate: '2026-11-22', workSummary: '小结' }, TODAY)
    expect(regularization.errors.effectiveDate).toContain('不能早于今天')

    const resignation = validateResignationDraft({ effectiveDate: '2026-11-01', reason: '个人原因', handoverPlan: '' }, TODAY)
    expect(resignation.errors.effectiveDate).toContain('不能早于今天')
  })

  it('日期格式必须是 YYYY-MM-DD', () => {
    const result = validateRegularizationDraft({ effectiveDate: '2026/12/01', workSummary: '小结' }, TODAY)
    expect(result.errors.effectiveDate).toContain('YYYY-MM-DD')
  })

  it('转正必须填工作小结，且不超过 2000 码点', () => {
    expect(validateRegularizationDraft({ effectiveDate: '2026-12-01', workSummary: '  ' }, TODAY).errors.workSummary)
      .toContain('工作小结')
    expect(
      validateRegularizationDraft({ effectiveDate: '2026-12-01', workSummary: 'x'.repeat(2001) }, TODAY).errors.workSummary,
    ).toContain('最多 2000 字')
  })

  it('离职原因必填，交接说明选填但超过 2000 码点要拦', () => {
    expect(validateResignationDraft({ effectiveDate: '2026-12-01', reason: '', handoverPlan: '' }, TODAY).errors.reason)
      .toContain('离职原因')
    const tooLong = validateResignationDraft(
      { effectiveDate: '2026-12-01', reason: '个人原因', handoverPlan: 'x'.repeat(2001) },
      TODAY,
    )
    expect(tooLong.errors.handoverPlan).toContain('最多 2000 字')
    expect(tooLong.errors.reason).toBeUndefined()
  })

  it('合法表单通过', () => {
    expect(validateRegularizationDraft({ effectiveDate: '2026-12-01', workSummary: '试用期小结' }, TODAY).ok).toBe(true)
    expect(
      validateResignationDraft({ effectiveDate: '2026-12-01', reason: '个人原因', handoverPlan: '已安排交接' }, TODAY).ok,
    ).toBe(true)
  })
})

describe('提交载荷组装', () => {
  it('加班：时间带 +08:00 且整点秒，事由去首尾空白', () => {
    const request = buildOvertimeRequest(
      { overtimeType: 'WORKDAY', startWall: '2026-11-24T18:00', endWall: '2026-11-24T21:00', reason: '  发布保障  ' },
      'req-1',
    )
    expect(request).toEqual({
      overtimeType: 'WORKDAY',
      startTime: '2026-11-24T18:00:00+08:00',
      endTime: '2026-11-24T21:00:00+08:00',
      reason: '发布保障',
      requestId: 'req-1',
    })
  })

  it('转正：只带适用字段 —— 不能把离职/加班的字段静默带入（契约第 20 行）', () => {
    const request = buildRegularizationRequest({ effectiveDate: '2026-12-01', workSummary: ' 小结 ' }, 'req-2')
    expect(request).toEqual({ effectiveDate: '2026-12-01', workSummary: '小结', requestId: 'req-2' })
    expect('reason' in request).toBe(false)
    expect('handoverPlan' in request).toBe(false)
    expect('startTime' in request).toBe(false)
  })

  it('离职：交接说明为空白时省略该字段，而不是发空串', () => {
    const blank = buildResignationRequest({ effectiveDate: '2026-12-01', reason: '个人原因', handoverPlan: '   ' }, 'req-3')
    expect(blank).toEqual({ effectiveDate: '2026-12-01', reason: '个人原因', requestId: 'req-3' })
    expect('handoverPlan' in blank).toBe(false)

    const filled = buildResignationRequest(
      { effectiveDate: '2026-12-01', reason: '个人原因', handoverPlan: ' 已交接 ' },
      'req-4',
    )
    expect(filled.handoverPlan).toBe('已交接')
  })
})

describe('错误分类', () => {
  it('时段重叠 / 同类申请已存在：不产生单据，可以换新幂等键', () => {
    const overlap = classifyStaffError(new ApiError('该时段已有加班', 409, 'OVERTIME_TIME_OVERLAP'))
    expect(overlap.scope).toBe('form')
    expect(overlap.detail).toContain('该时段已有加班')
    expect(overlap.keepRequestId).toBe(false)

    const exists = classifyStaffError(new ApiError('', 409, 'STAFF_APPLICATION_EXISTS'))
    expect(exists.title).toBe('已有同类申请')
    expect(exists.keepRequestId).toBe(false)
  })

  it('开始时间已过去：就地标红开始时间', () => {
    const info = classifyStaffError(new ApiError('加班开始时间不能早于当前时间', 400, 'START_TIME_IN_PAST'))
    expect(info.scope).toBe('field')
    expect(info.fieldErrors?.startTime).toContain('不能早于当前时间')
    expect(info.keepRequestId).toBe(false)
  })

  it('任务已办理 / 单据状态已变化：提示刷新，不假装成功', () => {
    expect(classifyStaffError(new ApiError('', 409, 'TASK_ALREADY_PROCESSED')).title).toBe('该任务已办理')
    expect(classifyStaffError(new ApiError('', 409, 'APPLICATION_STATE_CHANGED')).title).toBe('单据状态已变化')
  })

  it('网络中断与 5xx 属于「结果未知」：必须保留原幂等键', () => {
    expect(classifyStaffError(new ApiError('无法连接服务器')).keepRequestId).toBe(true)
    expect(classifyStaffError(new ApiError('服务端错误', 500, 'INTERNAL_ERROR')).keepRequestId).toBe(true)
  })

  it('审批路径不可用的两个 422 沿用既有口径，并优先回显服务端原话', () => {
    const unavailable = classifyStaffError(new ApiError('必要审批人缺失', 422, 'APPROVER_UNAVAILABLE'))
    expect(unavailable.title).toBe('无法确定有效审批人')
    expect(unavailable.detail).toBe('必要审批人缺失')

    const unsupported = classifyStaffError(new ApiError('总部负责人本人申请暂不支持提交', 422, 'APPLICANT_APPROVAL_UNSUPPORTED'))
    expect(unsupported.title).toBe('该情形暂不支持')
    expect(unsupported.detail).toContain('总部负责人本人申请暂不支持提交')
  })

  it('字段级错误只接受前端认识的字段名，其余忽略', () => {
    const error = new ApiError('参数无效', 400, 'INVALID_ARGUMENT', 'trace-1', {
      fieldErrors: { reason: '事由必填', unknownField: '不该渲染到界面', effectiveDate: '日期无效' },
    })
    const extracted = extractStaffFieldErrors(error)
    expect(extracted).toEqual({ reason: '事由必填', effectiveDate: '日期无效' })
  })

  it('加班类型标签：认识的给中文名，未知一律「—」而不是猜一个', () => {
    expect(overtimeTypeLabel('WORKDAY')).toBe('工作日')
    expect(overtimeTypeLabel('REST_DAY')).toBe('休息日')
    expect(overtimeTypeLabel('PUBLIC_HOLIDAY')).toBe('法定节假日')
    expect(overtimeTypeLabel('NOPE')).toBe('—')
  })
})
