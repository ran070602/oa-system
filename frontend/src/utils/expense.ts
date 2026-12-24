/**
 * 普通费用报销的表单规则、载荷组装与错误分类。
 *
 * 契约：`docs/api/approval-operations-implementation.md` 的「## 费用报销」一节。
 * 这里只实现契约里**已确认**的规则，不做任何审批层级推断
 * （层级只来自服务端 `preview` 的 `estimatedNodes`；契约第 42 行：预算部门不改变审批路径）。
 *
 * 金额口径是本模块的重点：服务端用 `BigDecimal` 并在响应里返回**十进制字符串**，
 * 所以前端也全程按字符串处理 —— 校验用字符串长度与正则，不经过 `Number()`；
 * 只有「部门 ID」按契约是数值 ID，才用数字。
 */
import type { ExpenseApplicationSubmitRequest, ExpenseFieldError } from '../types/expense'
import type { DepartmentNode } from '../types/organization'
import { countCodePoints } from './leave'

/* -------------------------------------------------------------------------- */
/* 文案与限制                                                                   */
/* -------------------------------------------------------------------------- */

/** 业务中文名（提交回执、页面标题共用一处，避免两处文案漂移） */
export const EXPENSE_BUSINESS_LABEL = '费用报销'

/** 契约第 40 行：`expenseType` 是自由文本，最多 64 Unicode 码点 */
export const EXPENSE_TYPE_MAX_LENGTH = 64

/**
 * 契约第 40 行：金额上限 `9999999999999999.99`（必须**小于** `10000000000000000`）。
 * 这里存字符串而不是数字：`9999999999999999.99` 超过 IEEE 754 双精度能精确表示的整数范围，
 * 写成数字字面量会被舍入成 `10000000000000000`，反而把上限放大。
 */
export const EXPENSE_AMOUNT_MAX_TEXT = '9999999999999999.99'

/** 上限对应的整数位数：整数部分 ≤ 16 位即等价于「小于 1e16」，不需要浮点比较 */
export const EXPENSE_AMOUNT_INTEGER_DIGITS = 16

/**
 * `a-input-number` 的 `:min`。
 * 契约要求金额**大于 0**，而金额最多两位小数，所以最小合法值是 0.01 —— 不能用 0。
 */
export const EXPENSE_AMOUNT_MIN = 0.01

/** 金额小数位上限 */
export const EXPENSE_AMOUNT_DECIMALS = 2

/* -------------------------------------------------------------------------- */
/* 部门选项                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * 预算部门下拉项。`value` 就是 `org_department.id`（提交时作为 `budgetDepartmentId`），
 * `label` 是部门名称（带层级缩进前缀）。
 */
export interface ExpenseDepartmentOption {
  value: number
  label: string
}

/**
 * 把 `GET /v1/departments/tree` 的树**按深度优先拍平**成下拉项。
 *
 * 为什么要拍平：契约要求「必须能选到任意部门并显示名称」，而部门接口返回的是树。
 * 用扁平下拉 + 全角空格缩进表达层级，比树选择更不容易在窄屏下被截断；
 * 缩进只加在标签前缀上，部门名称本身保持原样，因此按名称搜索仍然可用。
 */
export function flattenDepartmentOptions(nodes: DepartmentNode[]): ExpenseDepartmentOption[] {
  const options: ExpenseDepartmentOption[] = []
  const walk = (list: DepartmentNode[], depth: number) => {
    for (const node of list) {
      options.push({ value: node.id, label: `${'　'.repeat(depth)}${node.name}` })
      if (node.children?.length) walk(node.children, depth + 1)
    }
  }
  walk(nodes, 0)
  return options
}

/* -------------------------------------------------------------------------- */
/* 草稿、校验与载荷组装                                                          */
/* -------------------------------------------------------------------------- */

export interface ExpenseDraft {
  /** 预算部门 ID；未选择为 null */
  budgetDepartmentId: number | null
  /**
   * 报销金额。`a-input-number` 开 `string-mode` 后产出十进制字符串（保精度）；
   * 类型里同时容纳 number，避免调用方为了过类型检查先做一次浮点转换。
   */
  requestedAmount: number | string | null
  /** 费用类型（自由文本） */
  expenseType: string
}

export interface ExpenseValidationResult {
  ok: boolean
  errors: Partial<Record<ExpenseFieldError, string>>
}

/** 金额原样转字符串：**不做 parseFloat**，空值给空串，交由「必填」规则处理 */
export function formatAmountInput(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return ''
  return typeof value === 'string' ? value.trim() : String(value)
}

/**
 * 金额校验。契约第 40 行：大于 0、最多两位小数、最大 `9999999999999999.99`。
 *
 * 全部走字符串判断，不做 `Number()` 转换：
 * - 正则限定「整数部分任意位数 + 最多两位小数」，格式错误与小数位超限一起报；
 * - 再按**整数部分位数**判上限（16 位以内的整数一定小于 1e16，与契约上限等价）；
 * - 最后要求至少含一个非 0 数字，排除 `0` / `0.00`。
 */
export function validateRequestedAmount(value: number | string | null | undefined): string {
  const text = formatAmountInput(value)
  if (!text) return '请填写报销金额'
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return `报销金额格式不正确：只能填数字，最多保留 ${EXPENSE_AMOUNT_DECIMALS} 位小数`
  }
  if (!/[1-9]/.test(text)) return '报销金额必须大于 0'
  const integerDigits = (text.split('.')[0] ?? '').replace(/^0+/, '').length
  if (integerDigits > EXPENSE_AMOUNT_INTEGER_DIGITS) {
    return `报销金额不能超过 ${EXPENSE_AMOUNT_MAX_TEXT} 元`
  }
  return ''
}

/**
 * 表单校验。契约第 40 行：预算部门必填且必须是有效部门（有效性最终由服务端确认）、
 * 金额大于 0 且最多两位小数、费用类型必填且 ≤ 64 码点。
 * 部门选项由页面从真实接口取回，所以这里只校验「选了没有 + 形状是否像 ID」。
 */
export function validateExpenseDraft(draft: ExpenseDraft): ExpenseValidationResult {
  const errors: Partial<Record<ExpenseFieldError, string>> = {}

  const departmentId = draft.budgetDepartmentId
  if (departmentId === null || departmentId === undefined) {
    errors.budgetDepartmentId = '请选择预算部门'
  } else if (!Number.isInteger(departmentId) || departmentId <= 0) {
    errors.budgetDepartmentId = '预算部门无效，请重新选择'
  }

  const amountError = validateRequestedAmount(draft.requestedAmount)
  if (amountError) errors.requestedAmount = amountError

  const typeText = draft.expenseType.trim()
  const typeLength = countCodePoints(typeText)
  if (typeLength === 0) {
    errors.expenseType = '请填写费用类型'
  } else if (typeLength > EXPENSE_TYPE_MAX_LENGTH) {
    errors.expenseType = `费用类型最多 ${EXPENSE_TYPE_MAX_LENGTH} 个字，当前 ${typeLength} 个字`
  }

  return { ok: Object.keys(errors).length === 0, errors }
}

/**
 * 组装提交 / 预览载荷。
 *
 * 金额**原样以字符串发出**：后端字段是 `BigDecimal`，JSON 字符串能完整保留小数位；
 * 若先转 `Number` 再发，大金额会被浮点数舍入（契约明确要求避免）。
 */
export function buildExpenseApplicationRequest(
  draft: ExpenseDraft,
  requestId: string,
): ExpenseApplicationSubmitRequest {
  return {
    budgetDepartmentId: Number(draft.budgetDepartmentId),
    requestedAmount: formatAmountInput(draft.requestedAmount),
    expenseType: draft.expenseType.trim(),
    requestId,
  }
}

/* -------------------------------------------------------------------------- */
/* 错误分类                                                                     */
/* -------------------------------------------------------------------------- */

/** 与请假 / 人事分类器同一套 scope 口径；`network` 由调用方按需映射成 `server` */
export type ExpenseApplicationErrorScope =
  | 'field'
  | 'form'
  | 'permission'
  | 'unavailable'
  | 'unknown-result'
  | 'server'
  | 'network'

export interface ExpenseApplicationErrorInfo {
  scope: ExpenseApplicationErrorScope
  title: string
  detail: string
  /** 服务端按字段给出的提示（`data.fieldErrors`），就地标红对应表单项 */
  fieldErrors?: Partial<Record<ExpenseFieldError, string>>
  /** 结果未知（网络中断 / 5xx）时必须沿用原幂等键，否则重试会变成第二笔新申请 */
  keepRequestId: boolean
}

const FIELD_KEYS: ExpenseFieldError[] = [
  'budgetDepartmentId',
  'requestedAmount',
  'expenseType',
  'requestId',
]

/** 只接受前端认识的字段名，其余忽略（不把服务端的未知键渲染到界面上） */
export function extractExpenseFieldErrors(
  error: unknown,
): Partial<Record<ExpenseFieldError, string>> | undefined {
  const data = (error as { data?: unknown } | null)?.data
  if (!data || typeof data !== 'object') return undefined
  const raw = (data as { fieldErrors?: unknown }).fieldErrors
  if (!raw || typeof raw !== 'object') return undefined
  const result: Partial<Record<ExpenseFieldError, string>> = {}
  for (const key of FIELD_KEYS) {
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value === 'string' && value) result[key] = value
  }
  return Object.keys(result).length ? result : undefined
}

function shaped(error: unknown): { status?: number; code?: string; message?: string; data?: unknown } | null {
  if (!error || typeof error !== 'object') return null
  const value = error as { status?: unknown; code?: unknown; message?: unknown; data?: unknown }
  if (typeof value.status !== 'number' && typeof value.code !== 'string') return null
  return {
    status: typeof value.status === 'number' ? value.status : undefined,
    code: typeof value.code === 'string' ? value.code : undefined,
    message: typeof value.message === 'string' ? value.message : undefined,
    data: value.data,
  }
}

/**
 * 把接口错误翻译成页面动作。错误码表见契约「## 费用报销」与「## 独立可选操作」两节。
 *
 * 分两类处理，不能混：
 * - 明确没产生单据的失败（字段校验、同键换内容、审批人缺失）→ 可以换新幂等键重来；
 * - 结果未知（网络中断、5xx）→ **必须保留原幂等键**，重试沿用的还是同一笔申请。
 *
 * `APPROVER_UNAVAILABLE` 与 `APPLICANT_APPROVAL_UNSUPPORTED` 是 422（契约明确「保留 422，不是 409」），
 * 这里按 `code` 分类、并且**优先回显服务端原话**，不落到通用的「提交失败」上。
 * 注意与差旅报销的 `classifyTravelError` 是**两套**分类器，不要互相复用。
 */
export function classifyExpenseApplicationError(error: unknown): ExpenseApplicationErrorInfo {
  const fieldErrors = extractExpenseFieldErrors(error)
  const info = shaped(error)

  if (!info) {
    return {
      scope: 'network',
      title: '无法连接服务器',
      detail: '请检查网络或后端服务后重试。已填内容已保留，可直接重试。',
      keepRequestId: true,
    }
  }

  const { status, code, message } = info
  const withFields = (result: ExpenseApplicationErrorInfo): ExpenseApplicationErrorInfo =>
    fieldErrors && !result.fieldErrors ? { ...result, fieldErrors } : result

  switch (code) {
    case 'INVALID_ARGUMENT':
      return withFields({
        scope: 'field',
        title: '填写内容有误',
        detail: message || '请按提示修正标红的字段后重新提交。',
        keepRequestId: false,
      })
    case 'AUTH_RETRY_REQUIRED':
      /*
       * 登录态在请求过程中失效：http.ts 为避免重复提交**没有**自动重放 POST，
       * 所以服务端是否已建单未知 —— 必须按「结果未知」处理：保留幂等键、先重读再决定是否重试。
       * 与 utils/approval-operation.ts 对同一错误码的处理保持一致。
       */
      return withFields({
        scope: 'unknown-result',
        title: '提交结果待确认',
        detail:
          message ||
          '登录状态已恢复，但为避免重复提交没有自动重发。请先刷新「我的申请」核对是否已建单，再决定是否重试。',
        keepRequestId: true,
      })
    case 'IDEMPOTENCY_KEY_REUSED':
      return withFields({
        scope: 'form',
        title: '请求标识与内容冲突',
        detail: '同一请求标识对应了不同的报销内容。请刷新页面后重新填写，不要直接重试。',
        keepRequestId: false,
      })
    case 'APPROVER_UNAVAILABLE':
      return withFields({
        scope: 'form',
        title: '无法确定有效审批人',
        detail:
          message ||
          '当前组织关系下没有可用的审批人（必要审批人缺失、已失效或缺少办理权限），请联系管理员。已填内容已保留。',
        keepRequestId: false,
      })
    case 'APPLICANT_APPROVAL_UNSUPPORTED':
      return withFields({
        scope: 'form',
        title: '该情形暂不支持提交',
        detail: message || '总部负责人本人申请费用报销暂不支持提交。已填内容已保留。',
        keepRequestId: false,
      })
    case 'TASK_ALREADY_PROCESSED':
      return withFields({
        scope: 'form',
        title: '该任务已办理',
        detail: '列表与详情已刷新，请确认最新状态后再操作。',
        keepRequestId: false,
      })
    case 'APPLICATION_STATE_CHANGED':
      return withFields({
        scope: 'form',
        title: '单据状态已变化',
        detail: '流程可能已结束或已撤回，请刷新列表与详情后再操作。',
        keepRequestId: false,
      })
    default:
      break
  }

  if (status === 401) {
    return {
      scope: 'permission',
      title: '登录状态已失效',
      detail: '请重新登录后再操作。已填内容已保留。',
      keepRequestId: true,
    }
  }
  if (status === 403) {
    return withFields({
      scope: 'permission',
      title: '没有权限',
      detail: message || '当前账号无权执行该操作（提交需要 leave.submit，撤回需要 leave.withdraw）。',
      keepRequestId: false,
    })
  }
  if (status === 404) {
    return withFields({
      scope: 'unavailable',
      title: '接口或单据不存在',
      detail: message || '该接口尚未接通或记录不存在，请稍后重试或联系管理员。',
      keepRequestId: false,
    })
  }
  if (status === 409) {
    return withFields({
      scope: 'form',
      title: '状态已变化',
      detail: message || '请刷新列表与详情后重试。',
      keepRequestId: false,
    })
  }
  if (status && status >= 500) {
    return {
      scope: 'server',
      title: '服务暂时不可用',
      detail: message || '请稍后重试；若持续失败请联系管理员。已填内容与请求标识已保留，可直接重试。',
      keepRequestId: true,
    }
  }
  return withFields({
    scope: 'form',
    title: '提交失败',
    detail: message || '请检查填写内容后重试。',
    keepRequestId: false,
  })
}

/**
 * 兼容别名：审批中心当前按 `classifyExpenseError` 导入，申请页与新建代码统一用
 * `classifyExpenseApplicationError`（与 `classifyLeaveError` / `classifyStaffError` 的命名口径一致）。
 * 两者是同一个函数，不要再各自实现一份。
 */
export const classifyExpenseError = classifyExpenseApplicationError