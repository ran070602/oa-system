import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/api/http'
import {
  OPERATION_COMMENT_MAX_LENGTH,
  OPERATION_LABEL,
  candidateActionOf,
  classifyOperationError,
  isAddSignKind,
  operationCommentLabel,
  operationHint,
  operationLabel,
  positionOf,
  validateOperationComment,
} from '../src/utils/approval-operation'

/**
 * 通用审批扩展动作（转办 / 前加签 / 后加签 / 回退）的文案、入参与错误分类。
 * 契约：`docs/api/approval-operations-implementation.md`（后端 `c663781`）。
 */

describe('动作文案与语义', () => {
  it('四个动作各有中文名，未知动作回退为中性文案而不是空白', () => {
    expect(OPERATION_LABEL).toEqual({
      TRANSFER: '转办',
      ADD_SIGN_BEFORE: '前加签',
      ADD_SIGN_AFTER: '后加签',
      RETURN_PREVIOUS: '回退',
    })
    expect(operationLabel('TRANSFER')).toBe('转办')
    expect(operationLabel('SOMETHING_NEW')).toBe('审批操作')
  })

  it('说明文案如实描述后果：转办与后加签都不能被读成「同意」', () => {
    expect(operationHint('TRANSFER')).toContain('不等于同意')
    expect(operationHint('ADD_SIGN_AFTER')).toContain('不等于同意')
    expect(operationHint('ADD_SIGN_BEFORE')).toContain('仍需单独决定')
    // 回退只退给「实际作出同意」的人，跳过加签人
    expect(operationHint('RETURN_PREVIOUS')).toContain('实际作出同意')
    expect(operationHint('RETURN_PREVIOUS')).toContain('跳过加签人')
  })

  it('加签类动作有位置；转办与回退没有位置、也不需要候选人', () => {
    expect(isAddSignKind('ADD_SIGN_BEFORE')).toBe(true)
    expect(isAddSignKind('ADD_SIGN_AFTER')).toBe(true)
    expect(isAddSignKind('TRANSFER')).toBe(false)

    expect(positionOf('ADD_SIGN_BEFORE')).toBe('BEFORE')
    expect(positionOf('ADD_SIGN_AFTER')).toBe('AFTER')
    expect(positionOf('TRANSFER')).toBeNull()
    expect(positionOf('RETURN_PREVIOUS')).toBeNull()

    expect(candidateActionOf('TRANSFER')).toBe('TRANSFER')
    expect(candidateActionOf('ADD_SIGN_BEFORE')).toBe('ADD_SIGN_BEFORE')
    expect(candidateActionOf('RETURN_PREVIOUS')).toBeNull()
  })

  it('意见输入框标签写明必填', () => {
    expect(operationCommentLabel('TRANSFER')).toContain('必填')
    expect(operationCommentLabel('RETURN_PREVIOUS')).toContain('回退')
  })
})

describe('意见校验', () => {
  it('必填：空串与纯空白都被拦下', () => {
    expect(validateOperationComment('')).not.toBe('')
    expect(validateOperationComment('   ')).not.toBe('')
    expect(validateOperationComment('\n\t ')).not.toBe('')
  })

  it('上限 500 Unicode 码点：恰好 500 通过、501 被拦下', () => {
    expect(OPERATION_COMMENT_MAX_LENGTH).toBe(500)
    expect(validateOperationComment('原'.repeat(500))).toBe('')
    const tooLong = validateOperationComment('原'.repeat(501))
    expect(tooLong).toContain('500')
  })

  it('正常文本通过', () => {
    expect(validateOperationComment('改由更熟悉该客户的同学处理')).toBe('')
  })
})

describe('错误分类', () => {
  it('任务已被处理 / 单据状态已变化：提示刷新，绝不假装成功', () => {
    const processed = classifyOperationError(new ApiError('', 409, 'TASK_ALREADY_PROCESSED'))
    expect(processed.title).toBe('该任务已处理')
    expect(processed.detail).toContain('刷新')
    expect(processed.keepRequestId).toBe(false)

    const changed = classifyOperationError(new ApiError('', 409, 'APPLICATION_STATE_CHANGED'))
    expect(changed.title).toBe('单据状态已变化')
  })

  it('422 审批人不可用保留 422 语义：说明目标人不可用且当前待办仍保留', () => {
    const info = classifyOperationError(new ApiError('目标员工缺少办理权限', 422, 'APPROVER_UNAVAILABLE'))
    expect(info.title).toBe('无法确定有效审批人')
    // 优先服务端原话
    expect(info.detail).toBe('目标员工缺少办理权限')
    expect(info.keepRequestId).toBe(false)
  })

  it('400 字段错误：只接受 comment / targetEmployeeId / position，其余键丢掉', () => {
    const error = new ApiError('参数无效', 400, 'INVALID_ARGUMENT', 'trace-1', {
      fieldErrors: { comment: '请填写原因', targetEmployeeId: '请选择人员', unknown: '不该渲染', position: '位置无效' },
    })
    const info = classifyOperationError(error)
    expect(info.scope).toBe('field')
    expect(info.fieldErrors).toEqual({
      comment: '请填写原因',
      targetEmployeeId: '请选择人员',
      position: '位置无效',
    })
  })

  it('网络中断属于「结果未知」：禁止盲目重发，必须先重读', () => {
    const info = classifyOperationError(new ApiError('无法连接服务器'))
    expect(info.scope).toBe('network')
    expect(info.keepRequestId).toBe(true)
    expect(info.detail).toContain('重新读取')
  })

  it('401 提示先重读再决定是否重试（同样不自动重放）', () => {
    const info = classifyOperationError(new ApiError('未登录', 401, 'UNAUTHENTICATED'))
    expect(info.scope).toBe('permission')
    expect(info.title).toContain('登录')
    expect(info.keepRequestId).toBe(true)
  })

  it('403 明确无权限，不保留现场要求重放', () => {
    const info = classifyOperationError(new ApiError('没有权限', 403, 'FORBIDDEN'))
    expect(info.scope).toBe('permission')
    expect(info.keepRequestId).toBe(false)
  })
})