/**
 * 通用审批扩展动作（转办 / 前加签 / 后加签 / 回退）的文案、校验与错误分类。
 *
 * 契约：`docs/api/approval-operations-implementation.md` 的「## 独立可选操作」一节。
 *
 * 这里的 `operationHint` 是**操作说明**，不是规则横幅：它必须如实说清每个动作对任务归属的影响，
 * 尤其是「转办 / 后加签都**不等于同意**」——把这两句写错会直接误导审批人做出错误决定。
 *
 * 错误分类与人事三类（`classifyStaffError`）同口径：scope 取值集合一致，
 * 只是把「结果未知」并入 `server` / `network`（本模块没有幂等键，
 * `keepRequestId` 的含义是「不得盲目重发，必须先重读列表与详情核对」）。
 */
import type {
  AddSignPosition,
  CandidateAction,
  OperationFieldError,
  OperationKind,
} from '../types/approval-operation'
import { countCodePoints } from './leave'

/*
 * 码点计数是请假模块的纯函数（`'👍'.length === 2` 但码点数是 1），
 * 契约要求按 Unicode 码点限制意见长度，所以直接复用，不再复制第二份。
 */
export { countCodePoints }

/* -------------------------------------------------------------------------- */
/* 文案                                                                         */
/* -------------------------------------------------------------------------- */

/** 四个动作的中文文案 */
export const OPERATION_LABEL: Record<OperationKind, string> = {
  TRANSFER: '转办',
  ADD_SIGN_BEFORE: '前加签',
  ADD_SIGN_AFTER: '后加签',
  RETURN_PREVIOUS: '回退',
}

/** 动作中文名。服务端返回未知动作时回退为中性文案，不抛错、不渲染空白 */
export function operationLabel(kind: OperationKind | string): string {
  return OPERATION_LABEL[kind as OperationKind] ?? '审批操作'
}

/** 意见输入框标签。四个动作的意见**都必填**（契约第 19 行） */
export function operationCommentLabel(kind: OperationKind | string): string {
  return `${operationLabel(kind)}原因（必填）`
}

const OPERATION_HINT: Record<OperationKind, string> = {
  // 转办只换办理人，不产生业务结论：写成「同意」会让原办理人以为自己已经批过
  TRANSFER: '转办后原办理人失去该任务，由接收人处理；转办不等于同意。',
  // 前加签是「先插一个前置审批人」，原办理人之后仍要自己表态
  ADD_SIGN_BEFORE: '加签人先处理，同意后回到原办理人，原办理人仍需单独决定。',
  // 后加签最容易误解：安排加签人 ≠ 同意，原办理人仍要单独同意
  ADD_SIGN_AFTER: '安排加签人不等于同意：仍由原办理人单独同意，通过后才交给加签人。',
  // 回退跳过加签人，只退给真正作出过同意的业务办理人
  RETURN_PREVIOUS: '退回上一级实际作出同意的业务办理人重审，跳过加签人。',
}

/** 一句操作说明（如实描述该动作对任务归属的影响） */
export function operationHint(kind: OperationKind | string): string {
  return OPERATION_HINT[kind as OperationKind] ?? '该操作会改变当前任务的办理人。'
}

/** 是否为加签类动作（前加签 / 后加签）。用于把宽泛的 `OperationKind` 收窄后再取位置 */
export function isAddSignKind(
  kind: OperationKind | string,
): kind is 'ADD_SIGN_BEFORE' | 'ADD_SIGN_AFTER' {
  return kind === 'ADD_SIGN_BEFORE' || kind === 'ADD_SIGN_AFTER'
}

/**
 * 动作对应的加签位置。
 * 只有前加签 / 后加签有位置，转办与回退返回 `null` —— 调用方必须先收窄或判空，
 * 不要用断言把 `null` 压成位置值。
 */
export function positionOf(kind: 'ADD_SIGN_BEFORE'): 'BEFORE'
export function positionOf(kind: 'ADD_SIGN_AFTER'): 'AFTER'
export function positionOf(kind: OperationKind | string): AddSignPosition | null
export function positionOf(kind: OperationKind | string): AddSignPosition | null {
  if (kind === 'ADD_SIGN_BEFORE') return 'BEFORE'
  if (kind === 'ADD_SIGN_AFTER') return 'AFTER'
  return null
}

/** 动作是否需要候选人。回退没有目标人 */
export function candidateActionOf(kind: OperationKind | string): CandidateAction | null {
  if (kind === 'TRANSFER') return 'TRANSFER'
  if (kind === 'ADD_SIGN_BEFORE') return 'ADD_SIGN_BEFORE'
  if (kind === 'ADD_SIGN_AFTER') return 'ADD_SIGN_AFTER'
  return null
}

/* -------------------------------------------------------------------------- */
/* 输入校验                                                                     */
/* -------------------------------------------------------------------------- */

/** 意见长度上限。契约第 19 行：最多 500 Unicode 码点 */
export const OPERATION_COMMENT_MAX_LENGTH = 500

/**
 * 意见校验。返回空串表示通过，否则返回中文提示。
 *
 * 口径与后端 `StaffApplicationRequest.text` 一致：先 `strip()` 再按码点数计长，
 * 纯空白视为未填写；超过 500 码点由后端判 400，这里提前拦下避免白跑一次请求。
 */
export function validateOperationComment(comment: string): string {
  const trimmed = comment.trim()
  const length = countCodePoints(trimmed)
  if (length === 0) {
    return '请填写操作原因（不能只填空白）'
  }
  if (length > OPERATION_COMMENT_MAX_LENGTH) {
    return `操作原因最多 ${OPERATION_COMMENT_MAX_LENGTH} 字，当前 ${length} 字`
  }
  return ''
}

/* -------------------------------------------------------------------------- */
/* 错误分类                                                                     */
/* -------------------------------------------------------------------------- */

export type OperationErrorScope =
  | 'field'
  | 'permission'
  | 'notfound'
  | 'unavailable'
  | 'conflict'
  | 'form'
  | 'server'
  | 'network'

export interface OperationErrorInfo {
  scope: OperationErrorScope
  title: string
  detail: string
  /** 服务端按字段给出的提示（`data.fieldErrors`），就地标红对应表单项 */
  fieldErrors?: Partial<Record<OperationFieldError, string>>
  /**
   * 结果未知时为 `true`：**不得自动重发**。
   * 本模块没有幂等键，服务端也可能已经执行成功（任务 ID 已换新），
   * 必须先重新读取列表与详情确认结果，再由用户决定是否重试。
   */
  keepRequestId: boolean
}

/** 只接受前端认识的三个字段名，其余忽略（不把服务端的未知键渲染到界面上） */
const OPERATION_FIELD_KEYS: OperationFieldError[] = ['comment', 'targetEmployeeId', 'position']

function extractOperationFieldErrors(
  error: unknown,
): Partial<Record<OperationFieldError, string>> | undefined {
  const data = (error as { data?: unknown } | null)?.data
  if (!data || typeof data !== 'object') return undefined
  const raw = (data as { fieldErrors?: unknown }).fieldErrors
  if (!raw || typeof raw !== 'object') return undefined
  const result: Partial<Record<OperationFieldError, string>> = {}
  for (const key of OPERATION_FIELD_KEYS) {
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value === 'string' && value) result[key] = value
  }
  return Object.keys(result).length ? result : undefined
}

function shaped(
  error: unknown,
): { status?: number; code?: string; message?: string } | null {
  if (!error || typeof error !== 'object') return null
  const value = error as { status?: unknown; code?: unknown; message?: unknown }
  if (typeof value.status !== 'number' && typeof value.code !== 'string') return null
  return {
    status: typeof value.status === 'number' ? value.status : undefined,
    code: typeof value.code === 'string' ? value.code : undefined,
    message: typeof value.message === 'string' ? value.message : undefined,
  }
}

/**
 * 把接口错误翻译成页面动作。错误码表见契约第 33 行。
 *
 * 关键区别：
 * - 明确没产生新任务状态的失败（字段校验、权限、任务已被处理）→ 重读后按提示修正即可；
 * - **结果未知**（网络中断 / 5xx / 鉴权重放被拦）→ 保留现场、先重读，禁止盲目重发。
 */
export function classifyOperationError(error: unknown): OperationErrorInfo {
  const fieldErrors = extractOperationFieldErrors(error)
  const info = shaped(error)

  if (!info) {
    return {
      scope: 'network',
      title: '无法连接服务器',
      detail: '无法确认操作是否已生效。请检查网络后先重新读取列表与详情核对，再决定是否重试。',
      keepRequestId: true,
    }
  }

  const { status, code, message } = info
  const withFields = (result: OperationErrorInfo): OperationErrorInfo =>
    fieldErrors && !result.fieldErrors ? { ...result, fieldErrors } : result

  switch (code) {
    case 'INVALID_ARGUMENT':
      return withFields({
        scope: 'field',
        title: '填写内容有误',
        detail: message || '请按提示修正标红的字段后重新提交。',
        keepRequestId: false,
      })
    case 'TASK_ALREADY_PROCESSED':
      return withFields({
        scope: 'conflict',
        title: '该任务已处理',
        detail:
          message ||
          '该任务已被处理（可能由你或他人完成）。请刷新列表与详情，不要沿用旧任务 ID 重新提交。',
        keepRequestId: false,
      })
    case 'APPLICATION_STATE_CHANGED':
      return withFields({
        scope: 'conflict',
        title: '单据状态已变化',
        detail: message || '流程可能已推进或结束。请刷新列表与详情后，再按最新状态操作。',
        keepRequestId: false,
      })
    case 'APPROVER_UNAVAILABLE':
      // 契约要求保留 422 语义：目标人离职 / 停用 / 缺少办理权限，当前待办仍然保留
      return withFields({
        scope: 'unavailable',
        title: '无法确定有效审批人',
        detail:
          message ||
          '目标员工已离职、被停用或缺少该业务的办理权限，本次操作未生效，当前待办仍保留。请改选他人或联系管理员。',
        keepRequestId: false,
      })
    case 'APPLICANT_APPROVAL_UNSUPPORTED':
      return withFields({
        scope: 'form',
        title: '该情形暂不支持',
        detail: message || '当前单据不支持此操作，请联系管理员确认。',
        keepRequestId: false,
      })
    case 'AUTH_RETRY_REQUIRED':
      // 登录态在请求过程中失效，为避免重复提交没有自动重放：结果未知
      return withFields({
        scope: 'permission',
        title: '操作结果待确认',
        detail:
          message ||
          '登录状态已恢复，但为避免重复提交没有自动重发。请先重新读取列表与详情确认结果。',
        keepRequestId: true,
      })
    default:
      break
  }

  if (status === 401) {
    return {
      scope: 'permission',
      title: '登录状态已失效',
      detail: '请重新登录后先重新读取列表与详情，再决定是否重试。',
      keepRequestId: true,
    }
  }
  if (status === 403) {
    return withFields({
      scope: 'permission',
      title: '没有权限',
      detail: message || '只有该任务当前的办理人可以执行此操作。请刷新列表与详情确认任务归属。',
      keepRequestId: false,
    })
  }
  if (status === 404) {
    return withFields({
      scope: 'notfound',
      title: '任务不存在',
      detail: message || '该任务不存在或已失效，请刷新列表与详情后重试。',
      keepRequestId: false,
    })
  }
  if (status === 409) {
    return withFields({
      scope: 'conflict',
      title: '状态已变化',
      detail: message || '该任务或单据状态已变化，请刷新列表与详情后再操作。',
      keepRequestId: false,
    })
  }
  if (status === 422) {
    return withFields({
      scope: 'form',
      title: '操作未能执行',
      detail: message || '服务端拒绝了本次操作，请刷新后重试或联系管理员。',
      keepRequestId: false,
    })
  }
  if (status && status >= 500) {
    return {
      scope: 'server',
      title: '服务暂时不可用',
      detail: '无法确认操作是否已生效，请先重新读取列表与详情核对，不要直接重发。',
      keepRequestId: true,
    }
  }
  return withFields({
    scope: 'form',
    title: '操作失败',
    detail: message || '请刷新列表与详情后重试。',
    keepRequestId: false,
  })
}
