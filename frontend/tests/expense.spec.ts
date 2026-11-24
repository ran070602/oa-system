import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/api/http'
import {
  EXPENSE_AMOUNT_MAX_TEXT,
  EXPENSE_TYPE_MAX_LENGTH,
  buildExpenseApplicationRequest,
  classifyExpenseError,
  flattenDepartmentOptions,
  formatAmountInput,
  validateExpenseDraft,
  validateRequestedAmount,
} from '../src/utils/expense'
import type { DepartmentNode } from '../src/types/organization'

/**
 * 费用报销的校验、载荷与错误分类。
 * 契约：`docs/api/approval-operations-implementation.md` 的「## 费用报销」（后端 `c663781`）。
 * 金额是**十进制字符串**，任何一处 parseFloat 都会丢精度，所以这里的断言都盯着字符串本身。
 */

const validDraft = { budgetDepartmentId: 3, requestedAmount: '128.50', expenseType: '办公用品' }

const departmentTree: DepartmentNode[] = [
  {
    id: 1,
    code: 'HQ',
    name: '总部',
    parentId: null,
    children: [
      { id: 3, code: 'TECH', name: '技术部', parentId: 1 },
      { id: 12, code: 'FIN', name: '财务部', parentId: 1 },
    ],
  },
] as DepartmentNode[]

describe('报销金额校验', () => {
  it('必填', () => {
    expect(validateRequestedAmount('')).not.toBe('')
    expect(validateRequestedAmount(null)).not.toBe('')
    expect(validateRequestedAmount('   ')).not.toBe('')
  })

  it('必须大于 0：0 / 0.00 / 负数都被拦下', () => {
    expect(validateRequestedAmount('0')).not.toBe('')
    expect(validateRequestedAmount('0.00')).not.toBe('')
    expect(validateRequestedAmount('-1')).not.toBe('')
  })

  it('最多两位小数：1.234 被拦，1.2 / 1.23 通过', () => {
    expect(validateRequestedAmount('1.234')).not.toBe('')
    expect(validateRequestedAmount('1.2')).toBe('')
    expect(validateRequestedAmount('1.23')).toBe('')
  })

  it('上限 9999999999999999.99：边界值通过，再多一分钱被拦', () => {
    expect(EXPENSE_AMOUNT_MAX_TEXT).toBe('9999999999999999.99')
    expect(validateRequestedAmount(EXPENSE_AMOUNT_MAX_TEXT)).toBe('')
    expect(validateRequestedAmount('9999999999999999.98')).toBe('')
    expect(validateRequestedAmount('10000000000000000')).not.toBe('')
  })

  it('科学计数法与前导零：1e3 被拦，0128.5 仍按合法金额处理（不静默改值）', () => {
    // 契约要求「大于 0、最多两位小数」的十进制文本；1e3 不是合法输入
    expect(validateRequestedAmount('1e3')).not.toBe('')
    expect(formatAmountInput('0128.5')).toBe('0128.5')
  })
})

describe('费用类型校验', () => {
  it('必填且最多 64 个 Unicode 码点（emoji 按码点算，不按 UTF-16 单元）', () => {
    expect(EXPENSE_TYPE_MAX_LENGTH).toBe(64)
    const draft = { ...validDraft }
    expect(validateExpenseDraft({ ...draft, expenseType: '' }).ok).toBe(false)
    expect(validateExpenseDraft({ ...draft, expenseType: '   ' }).ok).toBe(false)
    expect(validateExpenseDraft({ ...draft, expenseType: '办'.repeat(64) }).ok).toBe(true)
    expect(validateExpenseDraft({ ...draft, expenseType: '办'.repeat(65) }).ok).toBe(false)
    // 64 个 emoji = 128 个 UTF-16 单元，但只有 64 个码点
    expect(validateExpenseDraft({ ...draft, expenseType: '🉐'.repeat(64) }).ok).toBe(true)
    expect(validateExpenseDraft({ ...draft, expenseType: '🉐'.repeat(65) }).ok).toBe(false)
  })
})

describe('草稿整体校验与载荷', () => {
  it('未选预算部门时不通过', () => {
    const result = validateExpenseDraft({ ...validDraft, budgetDepartmentId: null })
    expect(result.ok).toBe(false)
    expect(Object.keys(result.errors).length).toBeGreaterThan(0)
  })

  it('合法草稿通过，载荷金额保持字符串精度、requestId 为规范小写 UUID', () => {
    expect(validateExpenseDraft(validDraft).ok).toBe(true)
    // 幂等键由调用方持有：同一个键在重试时必须复用，才会被后端判为同一笔
    const requestId = '3f7c1a52-9b6d-4c1e-8a2f-0d5e6b7c8a90'
    const request = buildExpenseApplicationRequest(validDraft, requestId)
    expect(request.budgetDepartmentId).toBe(3)
    // 关键：金额不能被转成 number 再回写（大金额会丢精度）
    expect(String(request.requestedAmount)).toBe('128.50')
    expect(String(request.requestId)).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    // 重试用同一个键构造出的载荷完全一致
    expect(buildExpenseApplicationRequest(validDraft, requestId)).toEqual(request)
  })

  it('16 位整数金额：载荷里仍然是原字符串，不出现浮点误差', () => {
    const request = buildExpenseApplicationRequest(
      { ...validDraft, requestedAmount: '9999999999999999.99' },
      '3f7c1a52-9b6d-4c1e-8a2f-0d5e6b7c8a90',
    )
    expect(String(request.requestedAmount)).toBe('9999999999999999.99')
  })
})

describe('部门树拍平', () => {
  it('按层级顺序拍平，保留部门名称与 ID（提交用 ID）', () => {
    const options = flattenDepartmentOptions(departmentTree)
    expect(options.map((o) => o.value)).toEqual([1, 3, 12])
    // 层级用全角空格缩进：根部门无缩进，子部门前缀一个全角空格（不是普通空格）
    expect(options[0].label).toBe('总部')
    expect(options[1].label).toBe('　技术部')
    expect(options[2].label).toBe('　财务部')
  })
})

describe('错误分类', () => {
  it('费用类型/金额的 400 字段错误：只回填本业务的四个字段', () => {
    const info = classifyExpenseError(
      new ApiError('参数无效', 400, 'INVALID_ARGUMENT', 'trace', {
        fieldErrors: { requestedAmount: '金额最多两位小数', unknown: '不该出现', expenseType: '太长了' },
      }),
    )
    expect(info.scope).toBe('field')
    expect(info.fieldErrors).toEqual({ requestedAmount: '金额最多两位小数', expenseType: '太长了' })
  })

  it('幂等键被复用：明确失败，不能提示成功、也不能沿用旧键', () => {
    const info = classifyExpenseError(new ApiError('同键不同内容', 409, 'IDEMPOTENCY_KEY_REUSED'))
    expect(info.title).toBeTruthy()
    expect(info.keepRequestId).toBe(false)
  })

  it('422 审批人不可用优先回显服务端原话（保留 422 语义）', () => {
    const info = classifyExpenseError(new ApiError('缺少可用的财务复核人', 422, 'APPROVER_UNAVAILABLE'))
    expect(info.detail).toBe('缺少可用的财务复核人')
    expect(info.keepRequestId).toBe(false)
  })

  it('网络中断 / 5xx 属于结果未知：保留 requestId，禁止盲目重发', () => {
    const network = classifyExpenseError(new ApiError('无法连接服务器'))
    expect(network.scope).toBe('network')
    expect(network.keepRequestId).toBe(true)
    const server = classifyExpenseError(new ApiError('服务异常', 500, 'INTERNAL_ERROR'))
    expect(server.keepRequestId).toBe(true)
  })

  it('403 明确无权限，不需要保留现场', () => {
    const info = classifyExpenseError(new ApiError('没有权限', 403, 'FORBIDDEN'))
    expect(info.scope).toBe('permission')
    expect(info.keepRequestId).toBe(false)
  })
})
