import { describe, expect, it } from 'vitest'
import {
  REASON_MAX_LENGTH,
  beijingNowWallClock,
  approvalActionLabel,
  buildCompleteRequest,
  buildRequestId,
  classifyLeaveError,
  countCodePoints,
  durationHoursBetween,
  extractFieldErrors,
  formatDuration,
  handledActionTagColor,
  historyActionLabel,
  historyNoteLabel,
  isWholeHour,
  leaveTypeLabel,
  normalizeWall,
  pickerValueToWall,
  toWholeHourPickerValue,
  validateApprovalComment,
  validateLeaveDraft,
  wallClockToWire,
  wireToDisplay,
} from '../src/utils/leave'
import { ApiError } from '../src/api/http'

describe('请假时间与时区（固定 Asia/Shanghai，不使用浏览器本地时区）', () => {
  it('北京时间"现在"按 UTC+8 计算，与运行机器的时区无关', () => {
    // 2026-11-10T01:00:00Z == 北京时间 2026-11-10 09:00
    expect(beijingNowWallClock(new Date('2026-11-10T01:00:00Z'))).toBe('2026-11-10T09:00')
    // 跨日：UTC 前一天 23:30 → 北京时间次日 07:30
    expect(beijingNowWallClock(new Date('2026-11-09T23:30:00Z'))).toBe('2026-11-10T07:30')
  })

  it('线上格式为带 +08:00 的 ISO 8601，且分钟秒为 0', () => {
    expect(wallClockToWire('2026-11-10T09:00')).toBe('2026-11-10T09:00:00+08:00')
  })

  it('展示用墙上时间只做截断，不做时区换算', () => {
    expect(wireToDisplay('2026-11-10T09:00:00+08:00')).toBe('2026-11-10 09:00')
    expect(wireToDisplay('')).toBe('')
  })

  it('picker 值归一成墙上时间', () => {
    expect(pickerValueToWall('2026-11-10 09:00:00')).toBe('2026-11-10T09:00')
    expect(pickerValueToWall('')).toBe('')
    expect(pickerValueToWall(null)).toBe('')
  })

  it('整点判定：分钟必须为 00', () => {
    expect(isWholeHour('2026-11-10T09:00')).toBe(true)
    expect(isWholeHour('2026-11-10T09:30')).toBe(false)
  })
})

describe('请假时长（自然小时，左闭右开）', () => {
  it('业务规则示例：09:00 至 12:00 为 3 小时', () => {
    expect(durationHoursBetween('2026-11-10T09:00', '2026-11-10T12:00')).toBe(3)
  })

  it('跨日跨月按自然小时累加', () => {
    expect(durationHoursBetween('2026-11-10T09:00', '2026-11-12T18:00')).toBe(57)
    expect(durationHoursBetween('2026-11-30T22:00', '2026-12-01T02:00')).toBe(4)
  })

  it('相邻区间可衔接：12:00 结束与 12:00 开始不重叠', () => {
    expect(durationHoursBetween('2026-11-10T12:00', '2026-11-10T14:00')).toBe(2)
  })

  it('时长展示', () => {
    expect(formatDuration(8)).toBe('8 小时')
    expect(formatDuration(0)).toBe('—')
  })
})

describe('事由计数（Unicode 码点）', () => {
  it('emoji 算一个码点', () => {
    expect(countCodePoints('👍')).toBe(1)
    expect('👍'.length).toBe(2) // 与 UTF-16 长度不同，所以不能用 maxlength
    expect(countCodePoints('请假👍')).toBe(3)
  })

  it('组合字符按多个码点计（与契约一致）', () => {
    expect(countCodePoints('e\u0301')).toBe(2)
  })
})

describe('表单校验', () => {
  const NOW = '2026-11-10T08:00'
  const valid = {
    leaveType: 'PERSONAL' as const,
    startWall: '2026-11-10T09:00',
    endWall: '2026-11-10T12:00',
    reason: '家里有事',
  }

  it('合法输入通过并给出时长', () => {
    const result = validateLeaveDraft(valid, NOW)
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual({})
    expect(result.durationHours).toBe(3)
  })

  it('未选假别', () => {
    const result = validateLeaveDraft({ ...valid, leaveType: null }, NOW)
    expect(result.ok).toBe(false)
    expect(result.errors.leaveType).toContain('请选择请假类型')
  })

  it('V1 不允许补提：开始时间早于当前时间被拦下', () => {
    const result = validateLeaveDraft({ ...valid, startWall: '2026-11-09T09:00' }, NOW)
    expect(result.ok).toBe(false)
    expect(result.errors.startTime).toContain('不能早于当前时间')
  })

  it('结束时间必须晚于开始时间', () => {
    const result = validateLeaveDraft({ ...valid, endWall: '2026-11-10T09:00' }, NOW)
    expect(result.ok).toBe(false)
    expect(result.errors.endTime).toContain('必须晚于开始时间')
  })

  it('非整点被拦下', () => {
    const result = validateLeaveDraft({ ...valid, startWall: '2026-11-10T09:30' }, NOW)
    expect(result.ok).toBe(false)
    expect(result.errors.startTime).toContain('整点')
  })

  it('事由必填', () => {
    const result = validateLeaveDraft({ ...valid, reason: '   ' }, NOW)
    expect(result.ok).toBe(false)
    expect(result.errors.reason).toContain('请填写请假事由')
  })

  it('事由按码点判断上限：500 个 emoji 合法，501 个超限', () => {
    const ok = validateLeaveDraft({ ...valid, reason: '👍'.repeat(REASON_MAX_LENGTH) }, NOW)
    expect(ok.ok).toBe(true)

    const over = validateLeaveDraft({ ...valid, reason: '👍'.repeat(REASON_MAX_LENGTH + 1) }, NOW)
    expect(over.ok).toBe(false)
    expect(over.errors.reason).toContain('最多 500 字')
  })

  it('假别文案', () => {
    expect(leaveTypeLabel('PERSONAL')).toBe('事假')
    expect(leaveTypeLabel('ANNUAL')).toBe('年假')
    expect(leaveTypeLabel('SICK')).toBe('病假')
    expect(leaveTypeLabel('COMPENSATORY')).toBe('调休')
    expect(leaveTypeLabel('WHATEVER')).toBe('未知假别')
  })
})

describe('幂等键', () => {
  it('生成合法 UUID v4', () => {
    const id = buildRequestId()
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(buildRequestId()).not.toBe(id)
  })
})

describe('错误分类（契约错误码表）', () => {
  it('网络中断 → 结果未知，必须保留幂等键且不得提示成功', () => {
    const info = classifyLeaveError(new ApiError('无法连接服务器'))
    expect(info.scope).toBe('unknown-result')
    expect(info.keepRequestId).toBe(true)
    expect(info.title).toContain('未知')
  })

  it('5xx → 结果未知，保留幂等键', () => {
    const info = classifyLeaveError(new ApiError('服务暂时不可用', 500, 'INTERNAL_ERROR'))
    expect(info.scope).toBe('unknown-result')
    expect(info.keepRequestId).toBe(true)
  })

  it('404 → 接口未接通，明确标识而不是伪装成业务失败', () => {
    const info = classifyLeaveError(new ApiError('请求失败（404）', 404))
    expect(info.scope).toBe('unavailable')
    expect(info.keepRequestId).toBe(true)
  })

  it('403 → 无权限', () => {
    expect(classifyLeaveError(new ApiError('无权操作', 403, 'FORBIDDEN')).scope).toBe('permission')
  })

  it('START_TIME_IN_PAST → 定位到开始时间字段', () => {
    const info = classifyLeaveError(new ApiError('开始时间无效', 400, 'START_TIME_IN_PAST'))
    expect(info.scope).toBe('field')
    expect(info.field).toBe('startTime')
    expect(info.keepRequestId).toBe(false)
  })

  it('LEAVE_TIME_OVERLAP → 表单级提示，可换新键重来', () => {
    const info = classifyLeaveError(new ApiError('时段重叠', 409, 'LEAVE_TIME_OVERLAP'))
    expect(info.scope).toBe('form')
    expect(info.keepRequestId).toBe(false)
    expect(info.detail).toContain('占用时段')
  })

  it('IDEMPOTENCY_KEY_REUSED → 提示不要自动换键重试', () => {
    const info = classifyLeaveError(new ApiError('键冲突', 409, 'IDEMPOTENCY_KEY_REUSED'))
    expect(info.scope).toBe('form')
    expect(info.detail).toContain('不要直接重试')
  })

  it('审批人不可用类 → 保留表单内容，且优先显示服务端原话', () => {
    for (const code of ['APPROVER_UNAVAILABLE', 'APPLICANT_APPROVAL_UNSUPPORTED']) {
      // 有服务端原话时用原话（与出差/报销的口径一致）
      const withMessage = classifyLeaveError(new ApiError('总部负责人本人申请暂不支持提交', 422, code))
      expect(withMessage.scope).toBe('form')
      expect(withMessage.detail).toContain('总部负责人本人申请暂不支持提交')

      // 拿不到原话时回落到固定文案，并说明内容已保留
      const withoutMessage = classifyLeaveError(new ApiError('', 422, code))
      expect(withoutMessage.scope).toBe('form')
      expect(withoutMessage.detail).toContain('已填内容已保留')
    }
  })

  it('未知 code 回落到通用提示，不吞错', () => {
    const info = classifyLeaveError(new ApiError('奇怪的问题', 418, 'TEAPOT'))
    expect(info.scope).toBe('server')
    expect(info.detail).toContain('奇怪的问题')
  })
})

describe('字段级错误（实现文档：400 INVALID_ARGUMENT 的 data.fieldErrors）', () => {
  it('ApiError 会透传服务端 data 载荷', () => {
    const error = new ApiError('参数无效', 400, 'INVALID_ARGUMENT', 'trace-1', {
      fieldErrors: { reason: '事由不能为空' },
    })
    expect(error.data).toEqual({ fieldErrors: { reason: '事由不能为空' } })
  })

  it('从 data.fieldErrors 提取前端认识的字段，忽略未知键', () => {
    const error = new ApiError('参数无效', 400, 'INVALID_ARGUMENT', undefined, {
      fieldErrors: {
        reason: '事由不能为空',
        startTime: '开始时间必须是整点',
        endTime: '结束时间必须晚于开始时间',
        leaveType: '假别无效',
        somethingElse: '不该渲染到界面上',
      },
    })
    expect(extractFieldErrors(error)).toEqual({
      reason: '事由不能为空',
      startTime: '开始时间必须是整点',
      endTime: '结束时间必须晚于开始时间',
      leaveType: '假别无效',
    })
  })

  it('INVALID_ARGUMENT 带 fieldErrors 时归为字段级，并带上逐字段提示', () => {
    const error = new ApiError('参数无效', 400, 'INVALID_ARGUMENT', undefined, {
      fieldErrors: { reason: '事由不能为空' },
    })
    const info = classifyLeaveError(error)
    expect(info.scope).toBe('field')
    expect(info.fieldErrors).toEqual({ reason: '事由不能为空' })
    expect(info.keepRequestId).toBe(false)
  })

  it('没有 fieldErrors 时回落到表单级提示', () => {
    const info = classifyLeaveError(new ApiError('参数无效', 400, 'INVALID_ARGUMENT'))
    expect(info.scope).toBe('form')
    expect(info.fieldErrors).toBeUndefined()
  })

  it('data 结构异常时不抛错，安全回落', () => {
    for (const data of [null, 'x', 42, { fieldErrors: null }, { fieldErrors: 'x' }, {}]) {
      const info = classifyLeaveError(new ApiError('参数无效', 400, 'INVALID_ARGUMENT', undefined, data))
      expect(info.scope).toBe('form')
    }
  })
})

describe('时段冲突（实现文档：该码同时覆盖历史记录无法确认的情形）', () => {
  it('LEAVE_TIME_OVERLAP 的提示要说明历史记录也可能导致冲突', () => {
    const info = classifyLeaveError(new ApiError('时段冲突', 409, 'LEAVE_TIME_OVERLAP'))
    expect(info.scope).toBe('form')
    expect(info.detail).toContain('历史')
    expect(info.keepRequestId).toBe(false)
  })

  it('500 INTERNAL_ERROR 保留申请数据（keepRequestId 为真）', () => {
    const info = classifyLeaveError(new ApiError('服务端错误', 500, 'INTERNAL_ERROR'))
    expect(info.scope).toBe('unknown-result')
    expect(info.keepRequestId).toBe(true)
  })

  it('401 UNAUTHENTICATED 归为登录态失效，不当作可重试', () => {
    const info = classifyLeaveError(new ApiError('需要登录', 401, 'UNAUTHENTICATED'))
    expect(info.scope).toBe('permission')
    expect(info.title).toContain('登录状态')
    expect(info.keepRequestId).toBe(false)
  })
})

describe('墙上时间归一化（控件产出形态不唯一时的加固）', () => {
  it('容忍空格分隔、带秒、首尾空白 —— 都收敛成 YYYY-MM-DDTHH:mm', () => {
    expect(normalizeWall('2026-11-11 09:00:00')).toBe('2026-11-11T09:00')
    expect(normalizeWall('2026-11-11T09:00:00')).toBe('2026-11-11T09:00')
    expect(normalizeWall('  2026-11-11 09:00  ')).toBe('2026-11-11T09:00')
    expect(normalizeWall('2026-11-11  09:00')).toBe('2026-11-11T09:00')
  })

  it('形状不合法一律返回空串，不把垃圾往下传', () => {
    for (const bad of ['', null, undefined, 'not a date', '2026-11-11', '2026/11/11 09:00']) {
      expect(normalizeWall(bad as string)).toBe('')
    }
  })

  it('整点判定对空格分隔同样成立（这正是"选了整点却报必须选整点"的根因）', () => {
    expect(isWholeHour('2026-11-11 09:00:00')).toBe(true)
    expect(isWholeHour('2026-11-11T09:00')).toBe(true)
    expect(isWholeHour('2026-11-11 09:30:00')).toBe(false)
  })

  it('线上格式始终是带 T 的 +08:00 整点，即使入参用空格分隔', () => {
    expect(wallClockToWire('2026-11-11 09:00:00')).toBe('2026-11-11T09:00:00+08:00')
    expect(wallClockToWire('2026-11-11T09:00')).toBe('2026-11-11T09:00:00+08:00')
  })

  it('picker 值经归一后能通过表单校验（回归：空格导致校验失败）', () => {
    const result = validateLeaveDraft(
      {
        leaveType: 'PERSONAL',
        startWall: pickerValueToWall('2026-11-11 09:00:00'),
        endWall: pickerValueToWall('2026-11-12 09:00:00'),
        reason: '联调',
      },
      '2026-11-06T09:00',
    )
    expect(result.ok).toBe(true)
    expect(result.durationHours).toBe(24)
  })
})

describe('服务端字段级原因统一透传', () => {
  it('START_TIME_IN_PAST 也带上服务端的 fieldErrors', () => {
    const error = new ApiError('开始时间不能早于当前时间', 400, 'START_TIME_IN_PAST', undefined, {
      fieldErrors: { startTime: '请选择未来时间' },
    })
    const info = classifyLeaveError(error)
    expect(info.scope).toBe('field')
    expect(info.field).toBe('startTime')
    // 输入框下面要显示服务端给的原话，而不是前端自己猜的
    expect(info.fieldErrors).toEqual({ startTime: '请选择未来时间' })
  })

  it('LEAVE_TIME_OVERLAP 也带上服务端的字段级原因', () => {
    const error = new ApiError('时段冲突', 409, 'LEAVE_TIME_OVERLAP', undefined, {
      fieldErrors: { startTime: '该时段已被占用' },
    })
    expect(classifyLeaveError(error).fieldErrors).toEqual({ startTime: '该时段已被占用' })
  })

  it('无权限等非字段级错误不带 fieldErrors', () => {
    const error = new ApiError('无权操作', 403, 'FORBIDDEN', undefined, { fieldErrors: { reason: 'x' } })
    expect(classifyLeaveError(error).fieldErrors).toBeUndefined()
  })
})

describe('回归：控件值必须收敛到整点（面板初值带非零分钟）', () => {
  it('带非零分钟/秒的控件值一律向下取整到整点', () => {
    expect(toWholeHourPickerValue('2026-11-11 17:31:00')).toBe('2026-11-11 17:00:00')
    expect(toWholeHourPickerValue('2026-11-11 17:00:37')).toBe('2026-11-11 17:00:00')
    expect(toWholeHourPickerValue('2026-11-11 17:00:00')).toBe('2026-11-11 17:00:00')
    expect(toWholeHourPickerValue('')).toBe('')
    expect(toWholeHourPickerValue('乱码')).toBe('')
  })

  it('经收敛后的值必然通过整点校验 —— 用户看到的就是提交的', () => {
    // 面板可能给出 17:31，收敛后必须是 17:00 且校验通过
    const picked = toWholeHourPickerValue('2026-11-11 17:31:00')
    const wall = pickerValueToWall(picked)
    expect(wall).toBe('2026-11-11T17:00')
    expect(isWholeHour(wall)).toBe(true)

    const result = validateLeaveDraft(
      {
        leaveType: 'PERSONAL',
        startWall: pickerValueToWall(toWholeHourPickerValue('2026-11-11 09:00:00')),
        endWall: wall,
        reason: '回归',
      },
      '2026-11-06T09:00',
    )
    expect(result.ok).toBe(true)
    expect(result.durationHours).toBe(8)
  })

  it('提交载荷里的时间必然是整点（不会出现 17:31 这种值）', () => {
    const wire = wallClockToWire(pickerValueToWall(toWholeHourPickerValue('2026-11-11 17:31:00')))
    expect(wire).toBe('2026-11-11T17:00:00+08:00')
  })
})

describe('审批意见规则（负责人已确认：驳回必填、同意选填）', () => {
  it('驳回：空、纯空格、制表、全角空格一律不通过', () => {
    for (const value of ['', '   ', '\n\t ', '　', ' 　 ']) {
      expect(validateApprovalComment('REJECT', value)).toContain('驳回时必须填写')
    }
  })

  it('驳回：只要有实际内容就通过', () => {
    expect(validateApprovalComment('REJECT', '材料不齐，请补充')).toBe('')
  })

  it('同意：留空通过（意见选填）', () => {
    expect(validateApprovalComment('APPROVE', '')).toBe('')
    expect(validateApprovalComment('APPROVE', '   ')).toBe('')
    expect(validateApprovalComment('APPROVE', '已知悉')).toBe('')
  })

  it('请求体：空白意见不传 comment 字段（不把空串当成一次有效意见）', () => {
    expect(buildCompleteRequest('APPROVE', '   ')).toEqual({ action: 'APPROVE' })
    expect(buildCompleteRequest('REJECT', ' 材料不齐 ')).toEqual({ action: 'REJECT', comment: '材料不齐' })
  })

  it('动作与历史文案', () => {
    expect(approvalActionLabel('APPROVE')).toBe('同意')
    expect(approvalActionLabel('REJECT')).toBe('驳回')
    expect(historyActionLabel('SUBMIT')).toBe('提交申请')
    expect(historyActionLabel('APPROVE')).toBe('同意')
    expect(historyActionLabel('REJECT')).toBe('驳回')
    expect(historyActionLabel('WITHDRAW')).toBe('撤回')
    expect(historyActionLabel('WHAT')).toBe('未知动作')
    expect(historyActionLabel(null)).toBe('未知动作')
  })

  it('扩展动作有各自的文案：转办 / 加签 / 回退都不能显示成「同意」', () => {
    expect(historyActionLabel('TRANSFER')).toBe('转办')
    expect(historyActionLabel('ADD_SIGN_BEFORE')).toBe('前加签')
    expect(historyActionLabel('ADD_SIGN_AFTER')).toBe('后加签')
    expect(historyActionLabel('RETURN_PREVIOUS')).toBe('回退')
  })

  it('办理标签配色：只有同意是成功、驳回是失败，转办/加签/回退一律中性色', () => {
    expect(handledActionTagColor('APPROVE')).toBe('success')
    expect(handledActionTagColor('REJECT')).toBe('error')
    // 把转办染成红色会被读成「办理被拒」
    expect(handledActionTagColor('TRANSFER')).toBe('default')
    expect(handledActionTagColor('ADD_SIGN_BEFORE')).toBe('default')
    expect(handledActionTagColor('ADD_SIGN_AFTER')).toBe('default')
    expect(handledActionTagColor('RETURN_PREVIOUS')).toBe('default')
    expect(handledActionTagColor(null)).toBe('default')
  })

  it('意见栏标题随动作变化：转办/加签/回退填的不是审批结论', () => {
    expect(historyNoteLabel('APPROVE')).toBe('审批意见')
    expect(historyNoteLabel('REJECT')).toBe('审批意见')
    expect(historyNoteLabel('TRANSFER')).toBe('转办原因')
    expect(historyNoteLabel('ADD_SIGN_BEFORE')).toBe('加签说明')
    expect(historyNoteLabel('ADD_SIGN_AFTER')).toBe('加签说明')
    expect(historyNoteLabel('RETURN_PREVIOUS')).toBe('回退原因')
    expect(historyNoteLabel('SUBMIT')).toBe('说明')
  })
})