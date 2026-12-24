/**
 * 加班、转正、离职的表单规则、载荷组装与错误分类。
 *
 * 契约：`docs/api/staff-applications-v1.md`。这里只实现契约里**已确认**的规则，
 * 不做任何审批层级推断（层级只来自服务端 `preview` / 详情的 `currentNode`）。
 *
 * 时间口径与请假一致：一律用北京时间「墙上时间」，不经过浏览器本地时区。
 * 因此复用请假模块里那几个纯函数（`beijingNowWallClock` / `wallClockToWire` / `isWholeHour` …），
 * 不再复制第三份。
 */
import type {
  OvertimeType,
  StaffApplicationType,
  StaffFieldError,
  StaffSubmitRequest,
} from '../types/staff-application'
import {
  beijingNowWallClock,
  buildRequestId,
  countCodePoints,
  durationHoursBetween,
  isWholeHour,
  normalizeWall,
  pickerValueToWall,
  toWholeHourPickerValue,
  wallClockToWire,
  wireToDisplay,
} from './leave'

/* -------------------------------------------------------------------------- */
/* 文案与限制                                                                   */
/* -------------------------------------------------------------------------- */

/** 三类人事申请的路径值 → 业务中文名 */
export const STAFF_APPLICATION_LABEL: Record<StaffApplicationType, string> = {
  overtime: '加班',
  regularization: '转正',
  resignation: '离职',
}

/** 加班类型选项（与后端枚举一致；V1 无节假日日历，由员工自选） */
export const OVERTIME_TYPE_OPTIONS: ReadonlyArray<{ value: OvertimeType; label: string }> = [
  { value: 'WORKDAY', label: '工作日' },
  { value: 'REST_DAY', label: '休息日' },
  { value: 'PUBLIC_HOLIDAY', label: '法定节假日' },
]

export function overtimeTypeLabel(value: string | null | undefined): string {
  const hit = OVERTIME_TYPE_OPTIONS.find((option) => option.value === value)
  return hit ? hit.label : '—'
}

/** 契约第 20 行：`reason` ≤ 500 Unicode 码点，`workSummary` / `handoverPlan` ≤ 2000 */
export const REASON_MAX_LENGTH = 500
export const WORK_SUMMARY_MAX_LENGTH = 2000
export const HANDOVER_PLAN_MAX_LENGTH = 2000

/** 三类人事申请的业务名（用于「发起申请」入口与审批中心标签） */
export function staffApplicationLabel(type: StaffApplicationType | string): string {
  return STAFF_APPLICATION_LABEL[type as StaffApplicationType] ?? '人事申请'
}

/* -------------------------------------------------------------------------- */
/* 草稿与校验                                                                   */
/* -------------------------------------------------------------------------- */

export interface OvertimeDraft {
  overtimeType: OvertimeType | null
  /** 墙上时间 `YYYY-MM-DDTHH:mm` */
  startWall: string
  endWall: string
  reason: string
}

export interface RegularizationDraft {
  /** `yyyy-MM-dd` */
  effectiveDate: string
  workSummary: string
}

export interface ResignationDraft {
  effectiveDate: string
  reason: string
  handoverPlan: string
}

export interface StaffValidationResult {
  ok: boolean
  errors: Partial<Record<StaffFieldError, string>>
  /** 通过校验时的时长（仅加班有值，前端即时回显；落库以服务端为准） */
  durationHours: number
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * 加班表单校验。契约第 16-17 行：
 * 必填、整点、结束晚于开始、开始不得早于服务端当前时刻（V1 不允许补提）。
 * `now` 可注入，方便单测固定时间。
 */
export function validateOvertimeDraft(
  draft: OvertimeDraft,
  now: string = beijingNowWallClock(),
): StaffValidationResult {
  const errors: Partial<Record<StaffFieldError, string>> = {}

  if (!draft.overtimeType) {
    errors.overtimeType = '请选择加班类型'
  }

  if (!draft.startWall) {
    errors.startTime = '请选择开始时间'
  } else if (!isWholeHour(draft.startWall)) {
    errors.startTime = '开始时间必须选整点'
  } else if (draft.startWall < now) {
    errors.startTime = '开始时间不能早于当前时间，V1 不支持补提'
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
    errors.reason = '请填写加班事由'
  } else if (reasonLength > REASON_MAX_LENGTH) {
    errors.reason = `加班事由最多 ${REASON_MAX_LENGTH} 字，当前 ${reasonLength} 字`
  }

  const durationHours =
    !errors.startTime && !errors.endTime && draft.startWall && draft.endWall
      ? durationHoursBetween(draft.startWall, draft.endWall)
      : 0

  return { ok: Object.keys(errors).length === 0, errors, durationHours }
}

/**
 * 转正表单校验。契约第 11、18、19 行：
 * 生效日期必填、不得早于北京时间当天；工作小结必填、≤ 2000 码点。
 * 「不得早于入职日期」只有服务端拿得到员工档案，前端不猜。
 */
export function validateRegularizationDraft(
  draft: RegularizationDraft,
  today: string = beijingNowWallClock().slice(0, 10),
): StaffValidationResult {
  const errors: Partial<Record<StaffFieldError, string>> = {}

  if (!draft.effectiveDate) {
    errors.effectiveDate = '请选择期望转正日期'
  } else if (!DATE_PATTERN.test(draft.effectiveDate)) {
    errors.effectiveDate = '日期格式必须是 YYYY-MM-DD'
  } else if (draft.effectiveDate < today) {
    errors.effectiveDate = '期望转正日期不能早于今天'
  }

  const summaryLength = countCodePoints(draft.workSummary.trim())
  if (summaryLength === 0) {
    errors.workSummary = '请填写试用期工作小结'
  } else if (summaryLength > WORK_SUMMARY_MAX_LENGTH) {
    errors.workSummary = `工作小结最多 ${WORK_SUMMARY_MAX_LENGTH} 字，当前 ${summaryLength} 字`
  }

  return { ok: Object.keys(errors).length === 0, errors, durationHours: 0 }
}

/** 离职表单校验。契约第 12、18、19 行：生效日期 + 事由必填，交接说明选填 */
export function validateResignationDraft(
  draft: ResignationDraft,
  today: string = beijingNowWallClock().slice(0, 10),
): StaffValidationResult {
  const errors: Partial<Record<StaffFieldError, string>> = {}

  if (!draft.effectiveDate) {
    errors.effectiveDate = '请选择期望离职日期'
  } else if (!DATE_PATTERN.test(draft.effectiveDate)) {
    errors.effectiveDate = '日期格式必须是 YYYY-MM-DD'
  } else if (draft.effectiveDate < today) {
    errors.effectiveDate = '期望离职日期不能早于今天'
  }

  const reasonLength = countCodePoints(draft.reason.trim())
  if (reasonLength === 0) {
    errors.reason = '请填写离职原因'
  } else if (reasonLength > REASON_MAX_LENGTH) {
    errors.reason = `离职原因最多 ${REASON_MAX_LENGTH} 字，当前 ${reasonLength} 字`
  }

  const planLength = countCodePoints(draft.handoverPlan.trim())
  if (planLength > HANDOVER_PLAN_MAX_LENGTH) {
    errors.handoverPlan = `交接说明最多 ${HANDOVER_PLAN_MAX_LENGTH} 字，当前 ${planLength} 字`
  }

  return { ok: Object.keys(errors).length === 0, errors, durationHours: 0 }
}

/* -------------------------------------------------------------------------- */
/* 载荷组装                                                                     */
/* -------------------------------------------------------------------------- */

/** 加班：带上类型、起止（`+08:00`）与事由 */
export function buildOvertimeRequest(draft: OvertimeDraft, requestId: string): StaffSubmitRequest {
  return {
    overtimeType: draft.overtimeType ?? undefined,
    startTime: wallClockToWire(draft.startWall),
    endTime: wallClockToWire(draft.endWall),
    reason: draft.reason.trim(),
    requestId,
  }
}

/** 转正：只带生效日期与工作小结（契约第 20 行：不适用的字段必须省略） */
export function buildRegularizationRequest(
  draft: RegularizationDraft,
  requestId: string,
): StaffSubmitRequest {
  return {
    effectiveDate: draft.effectiveDate,
    workSummary: draft.workSummary.trim(),
    requestId,
  }
}

/** 离职：生效日期 + 事由，交接说明空白时省略（服务端按 null 处理） */
export function buildResignationRequest(draft: ResignationDraft, requestId: string): StaffSubmitRequest {
  const plan = draft.handoverPlan.trim()
  return {
    effectiveDate: draft.effectiveDate,
    reason: draft.reason.trim(),
    ...(plan ? { handoverPlan: plan } : {}),
    requestId,
  }
}

/*
 * 把页面要用的共享助手从这里再导出一次：
 * 三个申请页只需要 import 本模块，不必各自记住这些助手住在请假模块里。
 */
export {
  beijingNowWallClock,
  buildRequestId,
  countCodePoints,
  durationHoursBetween,
  isWholeHour,
  normalizeWall,
  pickerValueToWall,
  toWholeHourPickerValue,
  wallClockToWire,
  wireToDisplay,
}

/* -------------------------------------------------------------------------- */
/* 错误分类                                                                     */
/* -------------------------------------------------------------------------- */

export type StaffErrorScope = 'field' | 'form' | 'permission' | 'unavailable' | 'unknown-result' | 'server' | 'network'

export interface StaffErrorInfo {
  scope: StaffErrorScope
  title: string
  detail: string
  /** 服务端按字段给出的提示（`data.fieldErrors`），就地标红对应表单项 */
  fieldErrors?: Partial<Record<StaffFieldError, string>>
  /** 结果未知（网络中断 / 5xx）时必须沿用原幂等键，否则重试会变成第二笔新申请 */
  keepRequestId: boolean
}

const FIELD_KEYS: StaffFieldError[] = [
  'overtimeType',
  'startTime',
  'endTime',
  'reason',
  'effectiveDate',
  'workSummary',
  'handoverPlan',
]

/** 只接受前端认识的字段名，其余忽略（不把服务端的未知键渲染到界面上） */
export function extractStaffFieldErrors(
  error: unknown,
): Partial<Record<StaffFieldError, string>> | undefined {
  const data = (error as { data?: unknown } | null)?.data
  if (!data || typeof data !== 'object') return undefined
  const raw = (data as { fieldErrors?: unknown }).fieldErrors
  if (!raw || typeof raw !== 'object') return undefined
  const result: Partial<Record<StaffFieldError, string>> = {}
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
 * 把接口错误翻译成页面动作。错误码表见契约第 102-117 行。
 *
 * 关键区别：
 * - 明确不产生单据的失败（字段校验、时间在 past、时段重叠、同类已存在）→ 可以换新幂等键重来；
 * - 结果未知（网络中断、5xx）→ **必须保留原幂等键**，重试沿用同一笔申请。
 */
export function classifyStaffError(error: unknown): StaffErrorInfo {
  const fieldErrors = extractStaffFieldErrors(error)
  const info = shaped(error)

  if (!info) {
    return {
      scope: 'network',
      title: '无法连接服务器',
      detail: '请检查网络或后端服务后重试。',
      keepRequestId: true,
    }
  }

  const { status, code, message } = info
  const withFields = (result: StaffErrorInfo): StaffErrorInfo =>
    fieldErrors && !result.fieldErrors ? { ...result, fieldErrors } : result

  switch (code) {
    case 'INVALID_ARGUMENT':
      return withFields({
        scope: 'field',
        title: '填写内容有误',
        detail: message || '请按提示修正标红的字段后重新提交。',
        keepRequestId: false,
      })
    case 'START_TIME_IN_PAST':
      return withFields({
        scope: 'field',
        title: '开始时间已过去',
        detail: message || '加班开始时间不能早于当前时间，V1 不支持补提，请调整开始时间。',
        fieldErrors: { startTime: message || '开始时间不能早于当前时间，V1 不支持补提' },
        keepRequestId: false,
      })
    case 'OVERTIME_TIME_OVERLAP':
      return withFields({
        scope: 'form',
        title: '该时段已被占用',
        detail: message || '同一员工的审批中或已同意加班不能重叠，请调整时段或先撤回冲突的申请。',
        keepRequestId: false,
      })
    case 'STAFF_APPLICATION_EXISTS':
      return withFields({
        scope: 'form',
        title: '已有同类申请',
        detail: message || '转正或离职同时只能有一张审批中或已同意的申请，请先查看「审批中心 · 我的申请」。',
        keepRequestId: false,
      })
    case 'IDEMPOTENCY_KEY_REUSED':
      return withFields({
        scope: 'form',
        title: '请求标识与内容冲突',
        detail: '同一请求标识对应了不同的内容。请刷新页面后重新填写，不要直接重试。',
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
        detail: '流程可能已结束，请刷新列表与详情后再操作。',
        keepRequestId: false,
      })
    case 'APPROVER_UNAVAILABLE':
      return withFields({
        scope: 'form',
        title: '无法确定有效审批人',
        detail: message || '当前组织关系下没有可用的审批人，请联系管理员。已填内容已保留。',
        keepRequestId: false,
      })
    case 'APPLICANT_APPROVAL_UNSUPPORTED':
      return withFields({
        scope: 'form',
        title: '该情形暂不支持',
        detail: message || '总部负责人本人申请暂不支持提交。已填内容已保留。',
        keepRequestId: false,
      })
    default:
      break
  }

  if (status === 401) {
    return { scope: 'permission', title: '登录状态已失效', detail: '请重新登录后再操作。', keepRequestId: true }
  }
  if (status === 403) {
    return withFields({
      scope: 'permission',
      title: '没有权限',
      detail: message || '当前账号无权执行该操作。',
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
