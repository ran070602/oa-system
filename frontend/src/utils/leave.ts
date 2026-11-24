/**
 * 请假 V1 的纯逻辑规则（无副作用、无 Vue 依赖，便于单测）。
 *
 * 业务依据：`docs/production/请假审批V1业务规则.md`、`docs/api/请假审批V1接口契约.md`
 *
 * **时区约定（契约第 13 行）**：前端固定按 Asia/Shanghai 展示与计算，**不使用浏览器本地时区推断**。
 * 本文件的实现方式：
 * - 「北京时间现在」= UTC 毫秒 + 8 小时，再取 UTC 分量。不经过 `Date` 的本地时区方法。
 * - 时长计算把墙上时间当作 UTC 解析，只做纯算术，跨夏令时/换时区都不会漂。
 * - 展示直接把 ISO 字符串截断取墙上时间，不做任何时区换算。
 */
import type { LeaveType } from '../types/leave'

/** 假别选项。契约第 63 行 */
export const LEAVE_TYPE_OPTIONS: ReadonlyArray<{ value: LeaveType; label: string }> = [
  { value: 'PERSONAL', label: '事假' },
  { value: 'ANNUAL', label: '年假' },
  { value: 'SICK', label: '病假' },
  { value: 'COMPENSATORY', label: '调休' },
]

const LEAVE_TYPE_LABEL: Record<LeaveType, string> = {
  PERSONAL: '事假',
  ANNUAL: '年假',
  SICK: '病假',
  COMPENSATORY: '调休',
}

export function leaveTypeLabel(type: LeaveType | string | null | undefined): string {
  if (!type) return '未知假别'
  return LEAVE_TYPE_LABEL[type as LeaveType] ?? '未知假别'
}

/**
 * 流程办结后「当前节点」的展示文案。
 *
 * 契约里 `currentNode` 在流程办结时为 `null`，列表与详情都需要一句可读的说明；
 * 文案集中在这里维护，避免列表卡片和详情面板各写一份。
 * （负责人已确认：办结后列表直接显示「流程已结束」，而不是占位符「—」。）
 */
export const FLOW_ENDED_LABEL = '流程已结束'

/** 事由长度上限（契约：最多 500 字，按 Unicode 码点计数） */
export const REASON_MAX_LENGTH = 500

/**
 * 按 **Unicode 码点** 计数（契约第 16 行）。
 * `'👍'.length === 2`，但码点数是 1；契约要求按码点，所以用 `Array.from` 展开。
 * 注：组合字符（如 `é` 由 e + ́ 组成）按多个码点计 —— 与契约一致。
 */
export function countCodePoints(text: string): number {
  return Array.from(text).length
}

/** 北京时间「现在」的墙上时间，形如 `2026-11-10T09:00`（整点对齐到分钟，不含秒） */
export function beijingNowWallClock(now: Date = new Date()): string {
  const beijing = new Date(now.getTime() + 8 * 60 * 60 * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${beijing.getUTCFullYear()}-${pad(beijing.getUTCMonth() + 1)}-${pad(beijing.getUTCDate())}` +
    `T${pad(beijing.getUTCHours())}:${pad(beijing.getUTCMinutes())}`
  )
}

/**
 * 把任意来源的时间字符串归一成「墙上时间」`YYYY-MM-DDTHH:mm`。
 *
 * 为什么要这么小心：日期控件的产出形态并不唯一 —— 可能带秒、可能用空格分隔
 * （`YYYY-MM-DD HH:mm:ss`）、可能带首尾空白。只要分隔符不是 `T`，
 * 整点校验就会失败、发出去的载荷也会被服务端判为非法格式，
 * 表现就是「明明选了整点却报必须选整点」。所以这里统一做一次收敛：
 * 去空白 → 空白串替换成 `T` → 取前 16 位 → 校验形状，不合格一律返回空串。
 */
export function normalizeWall(value: string | null | undefined): string {
  if (!value) return ''
  const compact = String(value).trim().replace(/\s+/g, 'T')
  const wall = compact.slice(0, 16)
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall) ? wall : ''
}

/** 墙上时间 → 契约要求的线上格式 `YYYY-MM-DDTHH:mm:ss+08:00`（内部先归一，避免空格混入） */
export function wallClockToWire(wall: string): string {
  return `${normalizeWall(wall)}:00+08:00`
}

/** 线上格式 → 展示用墙上时间 `YYYY-MM-DD HH:mm`（纯截断，不做时区换算） */
export function wireToDisplay(wire: string): string {
  if (!wire) return ''
  return wire.slice(0, 16).replace('T', ' ')
}

/**
 * 两个墙上时间之间的自然小时数（契约：结束减开始，左闭右开）。
 * 把墙上时间当 UTC 解析后相减，避免浏览器时区参与运算。
 */
export function durationHoursBetween(startWall: string, endWall: string): number {
  const start = Date.parse(`${startWall.slice(0, 16)}:00Z`)
  const end = Date.parse(`${endWall.slice(0, 16)}:00Z`)
  if (Number.isNaN(start) || Number.isNaN(end)) return 0
  return Math.round((end - start) / (60 * 60 * 1000))
}

/** 是否为整点（分钟必须为 0），契约要求时间粒度一小时。内部先归一，容忍空格分隔与秒 */
export function isWholeHour(wall: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(normalizeWall(wall))
}

/** 表单草稿：picker 产出的墙上时间字符串（`YYYY-MM-DD HH:00:00` 或 `YYYY-MM-DD HH:00`） */
export interface LeaveDraft {
  leaveType: LeaveType | null
  startWall: string
  endWall: string
  reason: string
}

export type LeaveFieldError = 'leaveType' | 'startTime' | 'endTime' | 'reason' | 'form'

export interface LeaveValidationResult {
  ok: boolean
  /** 字段级错误，键为表单字段名，值为中文提示 */
  errors: Partial<Record<LeaveFieldError, string>>
  /** 通过校验时的服务端时长提示值（仅前端即时回显，落库以服务端为准） */
  durationHours: number
}

/** 把 picker 的值（`YYYY-MM-DD HH:00:00`）归一成 `YYYY-MM-DDTHH:mm`；空值或非法值归一为空串 */
export function pickerValueToWall(value: string | null | undefined): string {
  return normalizeWall(value)
}

/**
 * 把日期控件的值**向下取整到整点**，返回控件 `value-format` 的形状（`YYYY-MM-DD HH:mm:ss`）。
 *
 * 为什么需要：控件的 `minuteStep` 只控制分钟列的**可选步长**，不会改写底层值；
 * 面板打开时又常以「当前时间」为初值。于是底层可能是 `17:31`，
 * 而格式化展示会把它显示成 `17:00` —— 用户看到的是整点，校验看到的是非整点。
 * 本系统时间粒度就是一小时，所以一律收敛到整点，让"看到的"就是"提交的"。
 */
export function toWholeHourPickerValue(value: string | null | undefined): string {
  const wall = normalizeWall(value)
  if (!wall) return ''
  return `${wall.slice(0, 13).replace('T', ' ')}:00:00`
}

/**
 * 表单校验。只实现业务规则文档里**已确认**的规则，不做任何审批层级推断。
 * `now` 可注入，方便单测固定时间。
 */
export function validateLeaveDraft(draft: LeaveDraft, now: string = beijingNowWallClock()): LeaveValidationResult {
  const errors: Partial<Record<LeaveFieldError, string>> = {}

  if (!draft.leaveType) {
    errors.leaveType = '请选择请假类型'
  }

  if (!draft.startWall) {
    errors.startTime = '请选择开始时间'
  } else if (!isWholeHour(draft.startWall)) {
    errors.startTime = '开始时间必须选整点'
  } else if (draft.startWall < now) {
    // V1 不支持补提：以服务器当前时间为准，前端先拦一道，最终仍以服务端校验为准
    errors.startTime = '开始时间不能早于当前时间，V1 不支持补提过去的请假'
  }

  if (!draft.endWall) {
    errors.endTime = '请选择结束时间'
  } else if (!isWholeHour(draft.endWall)) {
    errors.endTime = '结束时间必须选整点'
  }

  if (!errors.startTime && !errors.endTime && draft.startWall && draft.endWall) {
    if (draft.endWall <= draft.startWall) {
      errors.endTime = '结束时间必须晚于开始时间'
    }
  }

  const reasonLength = countCodePoints(draft.reason.trim())
  if (reasonLength === 0) {
    errors.reason = '请填写请假事由'
  } else if (reasonLength > REASON_MAX_LENGTH) {
    errors.reason = `请假事由最多 ${REASON_MAX_LENGTH} 字，当前 ${reasonLength} 字`
  }

  const durationHours =
    !errors.startTime && !errors.endTime && draft.startWall && draft.endWall
      ? durationHoursBetween(draft.startWall, draft.endWall)
      : 0

  return { ok: Object.keys(errors).length === 0, errors, durationHours }
}

/**
 * 生成幂等键（契约第 67 行：前端生成 UUID）。
 * 优先用 `crypto.randomUUID`；非安全上下文（某些内网 http）下退回手写 UUID v4。
 */
export function buildRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** 时长展示：`8 小时` */
export function formatDuration(hours: number): string {
  if (!Number.isFinite(hours) || hours <= 0) return '—'
  return `${hours} 小时`
}

/* -------------------------------------------------------------------------- */
/* 错误分类（契约第 73-89 行的错误码表）                                        */
/* -------------------------------------------------------------------------- */

export type LeaveErrorScope =
  /** 定位到某个字段，就地提示 */
  | 'field'
  /** 表单级错误，保留已填内容 */
  | 'form'
  /** 无权限 */
  | 'permission'
  /** 接口未接通（404）：明确标识，不伪装成业务失败 */
  | 'unavailable'
  /** 撤销/提交结果未知：绝不能断言成功 */
  | 'unknown-result'
  /** 意料之外的服务端错误 */
  | 'server'

export interface LeaveErrorInfo {
  scope: LeaveErrorScope
  field?: LeaveFieldError
  /** 服务端按字段给出的提示（来自 `data.fieldErrors`），就地标红对应表单项 */
  fieldErrors?: Partial<Record<LeaveFieldError, string>>
  title: string
  detail: string
  /**
   * 是否保留当前幂等键。
   * 结果未知（网络中断、5xx）时必须保留并沿用 —— 否则重试会变成第二笔新申请。
   * 明确的校验类失败（时间早于当前、时段重叠等）不产生申请，可以换新键重来。
   */
  keepRequestId: boolean
}

/**
 * 从 `data.fieldErrors` 取出字段级提示。
 * 实现文档：400 `INVALID_ARGUMENT` 时「请假表单错误的 `data.fieldErrors` 按字段给出提示」。
 * 只接受前端认识的四个字段名，其余忽略（不把服务端的未知键渲染到界面上）。
 */
export function extractFieldErrors(error: unknown): Partial<Record<LeaveFieldError, string>> | undefined {
  const data = (error as { data?: unknown } | null)?.data
  if (!data || typeof data !== 'object') return undefined
  const raw = (data as { fieldErrors?: unknown }).fieldErrors
  if (!raw || typeof raw !== 'object') return undefined
  const allowed: LeaveFieldError[] = ['leaveType', 'startTime', 'endTime', 'reason']
  const result: Partial<Record<LeaveFieldError, string>> = {}
  for (const key of allowed) {
    const value = (raw as Record<string, unknown>)[key]
    if (typeof value === 'string' && value) result[key] = value
  }
  return Object.keys(result).length ? result : undefined
}

/**
 * 把接口错误翻译成页面动作。**只依据 HTTP 状态与 `code` 判断，不匹配中文文案**（契约第 75 行）。
 */
function baseClassify(error: unknown): LeaveErrorInfo {
  const status = (error as { status?: number } | null)?.status
  const code = (error as { code?: string } | null)?.code
  const rawMessage = (error as { message?: string } | null)?.message

  // 契约第 82 行：无权限
  if (status === 403 || code === 'FORBIDDEN') {
    return {
      scope: 'permission',
      title: '没有权限执行该操作',
      detail: rawMessage || '当前账号无权提交或查看该内容（提交需要 leave.submit，待办需要 leave.decide）。',
      keepRequestId: false,
    }
  }

  // 401：登录态已失效。正常情况下 http 层会先尝试刷新，走到这里说明刷新也没成功。
  if (status === 401 || code === 'UNAUTHENTICATED') {
    return {
      scope: 'permission',
      title: '登录状态已失效',
      detail: '请重新登录后再试。已填写的内容不会被提交。',
      keepRequestId: false,
    }
  }

  // 后端尚未提供该端点：如实说“未接通”，不谎报成业务失败
  if (status === 404) {
    return {
      scope: 'unavailable',
      title: '接口尚未接通',
      detail: '后端还没有提供请假接口（404），本页暂时无法提交或查询。',
      keepRequestId: true,
    }
  }

  switch (code) {
    case 'START_TIME_IN_PAST':
      return {
        scope: 'field',
        field: 'startTime',
        title: '开始时间无效',
        detail: '开始时间不能早于当前时间，V1 不支持补提过去的请假。',
        keepRequestId: false,
      }
    case 'LEAVE_TIME_OVERLAP':
      return {
        scope: 'form',
        title: '该时段无法提交',
        // 实现文档：这个码同时覆盖「时段已占用」和「无流程关联的旧记录导致历史状态无法确认」
        detail:
          '待审批和已通过的申请会占用时段；与历史记录冲突、历史状态无法确认时也会被保守阻止。请调整开始或结束时间后重试。',
        keepRequestId: false,
      }
    /*
     * 审批路径规则（2026-11）引入的两个 422。
     * 口径与出差/报销的 `classifyTravelError` 对齐：**标题是类别名，详情优先用服务端原话**
     * （服务端会说明是缺审批人还是本人申请不支持），拿不到原话才回落到固定文案。
     */
    case 'APPROVER_UNAVAILABLE':
      return {
        scope: 'form',
        title: '无法确定有效审批人',
        detail: rawMessage || '当前组织关系下没有可用的审批人，请联系管理员。已填内容已保留。',
        keepRequestId: false,
      }
    case 'APPLICANT_APPROVAL_UNSUPPORTED':
      return {
        scope: 'form',
        title: '该情形暂不支持',
        detail: rawMessage || '总部负责人本人申请暂不支持提交。已填内容已保留。',
        keepRequestId: false,
      }
    case 'IDEMPOTENCY_KEY_REUSED':
      return {
        scope: 'form',
        title: '请求标识与内容冲突',
        detail: '同一请求标识对应了不同的内容。请刷新页面后重新填写，不要直接重试。',
        keepRequestId: false,
      }
    case 'TASK_ALREADY_PROCESSED':
      return {
        scope: 'form',
        title: '任务状态已变化',
        detail: '该任务已被处理，请刷新列表查看最新状态。',
        keepRequestId: false,
      }
    case 'APPLICATION_STATE_CHANGED':
      return {
        scope: 'form',
        title: '申请状态已变化',
        detail: '申请已被撤回或状态已变更，请刷新后重试。',
        keepRequestId: false,
      }
    case 'INVALID_ARGUMENT': {
      // 实现文档已给出字段级结构：`data.fieldErrors` 按字段提示
      const fieldErrors = extractFieldErrors(error)
      if (fieldErrors) {
        return {
          scope: 'field',
          fieldErrors,
          title: '表单校验未通过',
          detail: '请按提示修正标红的字段后重新提交。',
          keepRequestId: false,
        }
      }
      return {
        scope: 'form',
        title: '参数校验未通过',
        detail: rawMessage || '请检查填写的请假信息。',
        keepRequestId: false,
      }
    }
    default:
      break
  }

  if (status === undefined) {
    return {
      scope: 'unknown-result',
      title: '提交结果未知',
      detail: '请求没有拿到服务端响应，无法确认是否已提交成功。请先刷新「我的申请」确认结果，再决定是否重试；重试会沿用同一个请求标识。',
      keepRequestId: true,
    }
  }

  if (status >= 500) {
    return {
      scope: 'unknown-result',
      title: '服务端暂时不可用',
      detail: '服务端返回错误，无法确认提交结果。请稍后刷新「我的申请」确认，重试会沿用同一个请求标识。',
      keepRequestId: true,
    }
  }

  return {
    scope: 'server',
    title: '操作未完成',
    detail: rawMessage || `请求失败（${status}）`,
    keepRequestId: false,
  }
}

/**
 * 把接口错误翻译成页面动作（对外入口）。
 *
 * 在 `baseClassify` 之上统一补一层：只要服务端给了 `data.fieldErrors`，
 * 且该错误属于字段级/表单级，就把逐字段原因带上 —— 这样输入框下面显示的就是
 * **服务端真正的原因**（例如 `START_TIME_IN_PAST` 会带 `{"startTime":"请选择未来时间"}`），
 * 而不是前端自己猜的一句话。
 */
export function classifyLeaveError(error: unknown): LeaveErrorInfo {
  const info = baseClassify(error)
  const fieldErrors = extractFieldErrors(error)
  if (fieldErrors && !info.fieldErrors && (info.scope === 'field' || info.scope === 'form')) {
    return { ...info, fieldErrors }
  }
  return info
}

/* -------------------------------------------------------------------------- */
/* 第二批：办理与撤回的输入规则                                                  */
/* -------------------------------------------------------------------------- */

/** 办理动作 */
export type ApprovalActionKind = 'APPROVE' | 'REJECT'

/**
 * 审批意见规则（**负责人已确认**）：
 * - `REJECT`（驳回）：**必填，且不能为空白**；
 * - `APPROVE`（同意）：选填。
 *
 * 长度上限等仍未与后端对齐，所以这里**不设长度限制**，等契约给出后再补。
 * 返回空串表示通过，否则返回中文提示。
 */
export function validateApprovalComment(action: ApprovalActionKind, comment: string): string {
  if (action === 'REJECT' && comment.trim().length === 0) {
    return '驳回时必须填写审批意见'
  }
  return ''
}

/**
 * 组装办理请求体。
 * 意见为空白时**不传该字段**（而不是传空字符串），避免后端把 `""` 当成一次有效意见。
 */
export function buildCompleteRequest(action: ApprovalActionKind, comment: string) {
  const text = comment.trim()
  return text ? { action, comment: text } : { action }
}

/** 办理动作的中文文案 */
export function approvalActionLabel(action: ApprovalActionKind): string {
  return action === 'APPROVE' ? '同意' : '驳回'
}

/**
 * 办理动作的标签配色（时间线的「我的办理」用）。
 *
 * 只有 APPROVE 是成功、REJECT 是失败；转办 / 加签 / 回退**既不是同意也不是驳回**，
 * 一律给中性色 —— 把它们染成红色会让用户以为办理被拒。
 */
export function handledActionTagColor(action: string | null | undefined): 'success' | 'error' | 'default' {
  if (action === 'APPROVE') return 'success'
  if (action === 'REJECT') return 'error'
  return 'default'
}

/**
 * 历史条目的意见栏标题。
 *
 * 转办 / 加签 / 回退填的是**操作原因**，不是审批结论：
 * 统一写「审批意见」会让「转办 → 张三」下面挂着一句像是已批过的结论。
 */
export function historyNoteLabel(action: string | null | undefined): string {
  switch (action) {
    case 'APPROVE':
    case 'REJECT':
      return '审批意见'
    case 'TRANSFER':
      return '转办原因'
    case 'ADD_SIGN_BEFORE':
    case 'ADD_SIGN_AFTER':
      return '加签说明'
    case 'RETURN_PREVIOUS':
      return '回退原因'
    default:
      return '说明'
  }
}

/** 历史动作的中文文案（时间线用）。契约未定稿，映射表先在这里集中维护。 */
export function historyActionLabel(action: string | null | undefined): string {
  switch (action) {
    case 'SUBMIT':
      return '提交申请'
    case 'APPROVE':
      return '同意'
    case 'REJECT':
      return '驳回'
    case 'WITHDRAW':
      return '撤回'
    /*
     * 2026-11-24 的通用审批扩展动作（`docs/api/approval-operations-implementation.md`）。
     * 必须有自己的文案：这些动作**不等于同意**（转办只是换人、加签只是安排、回退只是重审），
     * 显示成「同意」会直接误导审批历史。
     */
    case 'TRANSFER':
      return '转办'
    case 'ADD_SIGN_BEFORE':
      return '前加签'
    case 'ADD_SIGN_AFTER':
      return '后加签'
    case 'RETURN_PREVIOUS':
      return '回退'
    default:
      return '未知动作'
  }
}