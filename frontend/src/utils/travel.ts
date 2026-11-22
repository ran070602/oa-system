/**
 * 出差 / 差旅报销的纯逻辑：枚举文案、时间与金额校验、错误分类。
 *
 * 所有口径都来自后端实际代码（`modules/travel` 的 `BusinessTripRequest` 与 `TravelRules`），
 * 前端提前做同样的校验只是为了**即时反馈**；最终判定仍在后端，页面不能因此省掉错误处理。
 */
import type { TripBusinessType } from '../types/travel'

/**
 * 与 `utils/leave.ts` 一致：这里用鸭子类型读取错误对象的 status/code/message/data，
 * 不从 `api/http.ts` 引入 ApiError —— utils 不应反向依赖 api 层。
 */
interface ShapeError {
  status?: number
  code?: string
  message?: string
  data?: unknown
}

function asShapeError(error: unknown): ShapeError | null {
  if (!error || typeof error !== 'object') return null
  const candidate = error as ShapeError & { name?: string }
  // 只认带 status 或业务 code 的响应错误；普通异常走 network 分支
  if (candidate.status === undefined && candidate.code === undefined) return null
  return candidate
}

/**
 * 出差类型选项。value 必须与后端 `BusinessTripRequest.TYPES` 完全一致；
 * label 是中文展示，取自后端语义。
 */
export const TRIP_TYPE_OPTIONS: ReadonlyArray<{ value: TripBusinessType; label: string }> = [
  { value: 'CUSTOMER_VISIT', label: '客户拜访' },
  { value: 'PROJECT_IMPLEMENTATION', label: '项目实施' },
  { value: 'BUSINESS_NEGOTIATION', label: '商务谈判' },
  { value: 'MEETING_TRAINING', label: '会议培训' },
  { value: 'INTERNAL_COLLABORATION', label: '内部协作' },
  { value: 'OTHER', label: '其他' },
]

export function tripTypeLabel(value: string | null | undefined): string {
  return TRIP_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? value ?? '—'
}

/** 城市名长度上限（后端按 codePointCount ≤255） */
export const CITY_MAX_CODE_POINTS = 255

/** 事由/备注的字节上限（后端按 UTF-8 字节数 ≤65535）。UI 用字符计数提示，提交前仍以后端为准 */
export const PURPOSE_MAX_BYTES = 65_535

/** 附件规则（后端 TravelExpenseAttachmentService） */
export const ATTACHMENT_MAX_COUNT = 5
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
export const ATTACHMENT_ALLOWED_EXTENSIONS = ['.pdf', '.png', '.jpg', '.jpeg'] as const

/** 按 Unicode 字符计数，避免 emoji 被算成 1 个 */
export function countCodePoints(value: string): number {
  return Array.from(value).length
}

/** 字符串的 UTF-8 字节数（与后端 purpose/remark 的上限口径一致） */
export function utf8ByteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

/** 把墙上时间（`YYYY-MM-DDTHH:mm`）转成线上格式；与请假一致，固定 +08:00 */
export function wallClockToWire(wall: string): string {
  return `${wall.slice(0, 16)}:00+08:00`
}

/** 是否整点（后端要求分/秒/纳秒为 0） */
export function isWholeHour(wall: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:00$/.test(normalizeWall(wall))
}

/** 归一控件产出的时间串，容忍空格分隔与多余秒 */
export function normalizeWall(value: string | null | undefined): string {
  if (!value) return ''
  const compact = String(value).trim().replace(/\s+/g, 'T')
  const wall = compact.slice(0, 16)
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(wall) ? wall : ''
}

/**
 * 把日期控件的值向下取整到整点，返回控件 `value-format` 的形状（`YYYY-MM-DD HH:mm:ss`）。
 * 后端要求分/秒/纳秒为 0；控件面板可能带着「当前分钟」作为初值，所以统一收敛一次。
 */
export function toWholeHourPickerValue(value: string | null | undefined): string {
  const wall = normalizeWall(value)
  if (!wall) return ''
  return `${wall.slice(0, 13).replace('T', ' ')}:00:00`
}

/** 当前北京时间的墙上时钟（不依赖运行环境时区） */
export function beijingNowWallClock(now: Date = new Date()): string {
  const bj = new Date(now.getTime() + 8 * 3600_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${bj.getUTCFullYear()}-${pad(bj.getUTCMonth() + 1)}-${pad(bj.getUTCDate())}T${pad(bj.getUTCHours())}:${pad(bj.getUTCMinutes())}`
}

/** 两个墙上时间之间的自然小时（向下取整，与后端 Duration.toHours 一致） */
export function durationHoursBetween(startWall: string, endWall: string): number {
  const start = Date.parse(`${startWall.slice(0, 16)}:00Z`)
  const end = Date.parse(`${endWall.slice(0, 16)}:00Z`)
  if (Number.isNaN(start) || Number.isNaN(end)) return 0
  return Math.max(0, Math.floor((end - start) / 3600_000))
}

/** 后端把小时折算成天数：hours / 24，保留 1 位小数（HALF_UP） */
export function daysFromHours(hours: number): string {
  if (hours <= 0) return '0.0'
  const rounded = Math.round((hours / 24) * 10 + Number.EPSILON) / 10
  return rounded.toFixed(1)
}

/** 时长展示：出差同时给「天」和「小时」，与后端口径一致 */
export function formatTripDuration(hours: number): string {
  if (!hours || hours <= 0) return '—'
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  if (days === 0) return `${rest} 小时`
  return rest === 0 ? `${days} 天` : `${days} 天 ${rest} 小时`
}

/** 金额展示：最多 2 位小数；后端返回可能是字符串或数字 */
export function formatAmount(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  const num = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(num)) return String(value)
  return num.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/**
 * 金额输入校验（对齐后端 optionalAmount）：
 * 允许留空；填了就必须 >0、最多 2 位小数、整数部分不超过 16 位。
 */
export function validateOptionalAmount(value: number | string | null | undefined, fieldLabel: string): string {
  if (value === null || value === undefined || value === '') return ''
  const text = String(value)
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return `${fieldLabel}最多保留 2 位小数`
  const num = Number(text)
  if (!(num > 0)) return `${fieldLabel}必须大于 0`
  const integerDigits = text.split('.')[0].length
  if (integerDigits > 16) return `${fieldLabel}整数部分不能超过 16 位`
  return ''
}

export interface TravelDraftIssues {
  errors: Record<string, string>
  ok: boolean
}

/**
 * 出差表单校验。`allowPastStart=false`（后端对出差禁止补提过去的行程）；
 * 报销草稿走 `validateExpenseDraft`，后端**允许**过去时间。
 */
export function validateTripDraft(
  draft: {
    businessType: string
    departureCity: string
    destinationCity: string
    startWall: string
    endWall: string
    estimatedAmount: number | string | null
    purpose: string
  },
  nowWall: string = beijingNowWallClock(),
): TravelDraftIssues {
  const errors: Record<string, string> = {}

  if (!draft.businessType) {
    errors.businessType = '请选择出差类型'
  }
  for (const [field, label] of [
    ['departureCity', '出发城市'],
    ['destinationCity', '目的城市'],
  ] as const) {
    const value = draft[field].trim()
    if (!value) errors[field] = `请填写${label}`
    else if (countCodePoints(value) > CITY_MAX_CODE_POINTS) errors[field] = `${label}不能超过 ${CITY_MAX_CODE_POINTS} 个字符`
  }

  if (!draft.startWall) errors.startTime = '请选择开始时间'
  else if (!isWholeHour(draft.startWall)) errors.startTime = '开始时间必须选整点'

  if (!draft.endWall) errors.endTime = '请选择结束时间'
  else if (!isWholeHour(draft.endWall)) errors.endTime = '结束时间必须选整点'

  if (!errors.startTime && draft.startWall && draft.startWall < nowWall) {
    errors.startTime = '开始时间不能早于当前时间，出差申请不支持补报过去的行程'
  }
  if (!errors.startTime && !errors.endTime && draft.startWall && draft.endWall && draft.endWall <= draft.startWall) {
    errors.endTime = '结束时间必须晚于开始时间'
  }

  const amountIssue = validateOptionalAmount(draft.estimatedAmount, '预计金额')
  if (amountIssue) errors.estimatedAmount = amountIssue

  if (!draft.purpose.trim()) errors.purpose = '请填写出差事由'
  else if (utf8ByteLength(draft.purpose) > PURPOSE_MAX_BYTES) errors.purpose = '出差事由过长，请精简后重试'

  return { errors, ok: Object.keys(errors).length === 0 }
}

/**
 * 报销草稿校验。与出差的差异**来自后端**：
 * 草稿允许报销过去发生的时间（`allowPast = true`），所以这里不做「不能早于当前时间」检查。
 */
export function validateExpenseDraft(
  draft: {
    businessType: string
    startWall: string
    endWall: string
    requestedAmount: number | string | null
    purpose: string
  },
): TravelDraftIssues {
  const errors: Record<string, string> = {}

  if (!draft.businessType) errors.businessType = '请选择关联的出差类型'

  if (!draft.startWall) errors.startTime = '请选择出差开始时间'
  else if (!isWholeHour(draft.startWall)) errors.startTime = '开始时间必须选整点'

  if (!draft.endWall) errors.endTime = '请选择出差结束时间'
  else if (!isWholeHour(draft.endWall)) errors.endTime = '结束时间必须选整点'

  if (!errors.startTime && !errors.endTime && draft.startWall && draft.endWall && draft.endWall <= draft.startWall) {
    errors.endTime = '结束时间必须晚于开始时间'
  }

  const amountIssue = validateOptionalAmount(draft.requestedAmount, '报销金额')
  if (amountIssue) errors.requestedAmount = amountIssue

  if (!draft.purpose.trim()) errors.purpose = '请填写报销说明'
  else if (utf8ByteLength(draft.purpose) > PURPOSE_MAX_BYTES) errors.purpose = '报销说明过长，请精简后重试'

  return { errors, ok: Object.keys(errors).length === 0 }
}

/** 本地预检附件（后端还会校验内容与扩展名一致，那一步只能等响应） */
export function validateAttachmentLocal(file: File): string {
  if (file.size <= 0) return '附件内容为空，请重新选择'
  if (file.size > ATTACHMENT_MAX_BYTES) return '附件大小必须大于 0 且不超过 10 MB'
  const lower = file.name.toLowerCase()
  const matched = ATTACHMENT_ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))
  if (!matched) return '仅支持 PDF、PNG、JPG 文件'
  return ''
}

/** 附件体积展示 */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

/** 规范小写 UUID，作为 requestId */
export function buildRequestId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  // 兜底：浏览器非安全上下文时自己拼 v4
  const hex = (n: number) =>
    Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('')
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`
}

/* ------------------------------ 错误分类 ------------------------------ */

export type TravelErrorScope = 'field' | 'permission' | 'notfound' | 'unavailable' | 'conflict' | 'server' | 'network'

export interface TravelErrorInfo {
  scope: TravelErrorScope
  title: string
  detail: string
  /** 字段级原因，用于标红对应输入框 */
  fieldErrors?: Record<string, string>
}

function extractFieldErrors(error: unknown): Record<string, string> | undefined {
  const data = asShapeError(error)?.data as { fieldErrors?: unknown } | null | undefined
  if (!data || typeof data !== 'object') return undefined
  const raw = data.fieldErrors
  if (!raw || typeof raw !== 'object') return undefined
  const entries = Object.entries(raw as Record<string, unknown>).filter(([, v]) => typeof v === 'string')
  return entries.length ? (Object.fromEntries(entries) as Record<string, string>) : undefined
}

/**
 * 把接口错误翻译成页面动作。
 *
 * 后端这两个模块复用请假的错误码体系（`LeaveException`），另外还直接抛
 * HTTP 状态（403 / 404 / 503），所以这里同时按 code 与 status 分类。
 */
export function classifyTravelError(error: unknown): TravelErrorInfo {
  const fieldErrors = extractFieldErrors(error)

  const shaped = asShapeError(error)
  if (!shaped) {
    return { scope: 'network', title: '无法连接服务器', detail: '请检查网络或后端服务后重试。' }
  }
  const status = shaped.status
  const code = shaped.code
  const message = shaped.message

  const withFields = (info: TravelErrorInfo): TravelErrorInfo =>
    fieldErrors && !info.fieldErrors ? { ...info, fieldErrors } : info

  switch (code) {
    case 'INVALID_ARGUMENT': {
      // 标题是「类别」，详情才是服务端原话；两者不能是同一句，否则弹出来是两遍一样的话
      const firstField = fieldErrors ? Object.keys(fieldErrors)[0] : undefined
      return withFields({
        scope: 'field',
        title: '填写内容有误',
        detail: fieldErrors?.[firstField ?? ''] ?? message ?? '请按提示修正标红的字段后重新提交。',
      })
    }
    case 'IDEMPOTENCY_KEY_REUSED':
      return withFields({
        scope: 'conflict',
        title: '请求标识已被使用',
        detail: '同一个请求标识不能用于不同内容，请重新填写后再提交。',
      })
    case 'LEAVE_TIME_OVERLAP':
      return withFields({
        scope: 'conflict',
        title: '时段冲突',
        // 服务端原话（「该时段已有请假或出差申请」）放详情，标题保持类别名
        detail: message || '该时段已有请假或出差申请，请先撤回冲突的申请，或调整本次时间。',
        fieldErrors: { startTime: '该时段已有请假或出差申请', endTime: '该时段已有请假或出差申请' },
      })
    /*
     * 2026-11 审批路径规则引入的两个 422（`docs/api/approval-routing-rules-2026-11.md`）：
     * - APPLICANT_APPROVAL_UNSUPPORTED：总部负责人本人申请一律不支持（不能自审）；
     * - APPROVER_UNAVAILABLE：必要审批人缺失/失效/缺少办理权限（含财务复核人不可用）。
     * 它们的语义是「这次提交不被接受」，不是「组织配置查不到人」，
     * 所以不能落到下面 status===422 的通用标题「无法确定审批人」上——那个标题会误导。
     */
    case 'APPROVER_UNAVAILABLE':
      return withFields({
        // 出差/报销的错误范围类型没有 'form'：这两个码是「服务端拒绝本次提交」，用 'server'
        scope: 'server',
        title: '无法确定有效审批人',
        detail: message || '当前组织关系下没有可用的审批人，请联系管理员。已填内容已保留。',
      })
    case 'APPLICANT_APPROVAL_UNSUPPORTED':
      return withFields({
        // 出差/报销的错误范围类型没有 'form'：这两个码是「服务端拒绝本次提交」，用 'server'
        scope: 'server',
        title: '该情形暂不支持',
        detail: message || '总部负责人本人申请暂不支持提交。已填内容已保留。',
      })
    default:
      break
  }

  if (status === 401) {
    return { scope: 'permission', title: '登录状态已失效', detail: '请重新登录后再操作。' }
  }
  if (status === 403) {
    return { scope: 'permission', title: '没有权限', detail: message || '当前账号无权执行该操作。' }
  }
  if (status === 404) {
    return { scope: 'notfound', title: '记录不存在', detail: message || '该记录不存在，或你没有查看权限。' }
  }
  if (status === 422) {
    return withFields({
      scope: 'server',
      title: '无法确定审批人',
      detail: message || '请联系管理员完善组织与审批人配置。',
    })
  }
  if (status === 503) {
    return { scope: 'unavailable', title: '附件存储未配置', detail: message || '后端尚未配置附件目录，暂时无法上传。' }
  }
  if (status === 409) {
    return withFields({ scope: 'conflict', title: '状态已变化', detail: message || '请刷新后重试。' })
  }
  if (status && status >= 500) {
    return { scope: 'server', title: '服务暂时不可用', detail: message || '请稍后重试；若持续失败请联系管理员。' }
  }
  return withFields({ scope: 'field', title: '提交失败', detail: message || '请检查填写内容后重试。' })
}

/* -------------------------------------------------------------------------- */
/* 国内城市                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * 选择「其他」时的哨兵值。
 * 后端 `departure_city` / `destination_city` 是 `VARCHAR(255)` 自由字符串，
 * 所以清单之外的城市必须留出口：下拉里选「其他」后改为手工输入，提交的仍是城市名本身。
 */
export const OTHER_CITY_VALUE = '__OTHER_CITY__'

/**
 * 出差可选城市（暂限定国内）。
 *
 * 后端**没有**城市字典接口，所以这份清单只能由前端维护；它是「可选集合」而不是校验白名单 ——
 * 选「其他」时手工输入任意城市名同样合法（与后端自由字符串一致）。
 * 收录范围：直辖市 4、省会/首府 27、计划单列市 5、以及主要地级市。
 */
export const DOMESTIC_CITIES: readonly string[] = [
  // 直辖市
  '北京', '上海', '天津', '重庆',
  // 省会 / 首府
  '石家庄', '太原', '呼和浩特', '沈阳', '长春', '哈尔滨', '南京', '杭州', '合肥', '福州',
  '南昌', '济南', '郑州', '武汉', '长沙', '广州', '南宁', '海口', '成都', '贵阳',
  '昆明', '拉萨', '西安', '兰州', '西宁', '银川', '乌鲁木齐',
  // 计划单列市
  '深圳', '厦门', '宁波', '青岛', '大连',
  // 江苏
  '苏州', '无锡', '常州', '南通', '徐州', '扬州', '镇江', '盐城', '泰州', '连云港', '淮安', '宿迁',
  // 浙江
  '温州', '嘉兴', '绍兴', '金华', '台州', '湖州', '衢州', '丽水', '舟山',
  // 广东
  '东莞', '佛山', '珠海', '中山', '惠州', '汕头', '湛江', '江门', '肇庆', '茂名', '揭阳',
  // 福建
  '泉州', '漳州', '莆田', '龙岩', '三明', '南平', '宁德',
  // 山东
  '烟台', '潍坊', '淄博', '威海', '济宁', '临沂', '东营', '泰安', '日照', '聊城', '德州',
  // 河北 / 河南 / 山西 / 内蒙古
  '唐山', '保定', '廊坊', '秦皇岛', '邯郸', '沧州', '洛阳', '开封', '新乡', '许昌', '南阳', '大同', '包头', '鄂尔多斯',
  // 东北
  '鞍山', '抚顺', '吉林', '大庆', '齐齐哈尔', '牡丹江',
  // 华中 / 华南 / 西南 / 西北
  '宜昌', '襄阳', '岳阳', '株洲', '湘潭', '衡阳', '九江', '赣州', '芜湖', '蚌埠', '桂林', '三亚',
  '德阳', '绵阳', '乐山', '宜宾', '泸州', '南充', '达州', '遵义', '曲靖', '玉溪', '大理', '丽江',
  '咸阳', '宝鸡', '渭南', '榆林', '延安', '天水', '酒泉', '克拉玛依',
]

/** 下拉选项：城市名既是 value 也是 label，末项固定为「其他」 */
export const CITY_SELECT_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  ...DOMESTIC_CITIES.map((name) => ({ value: name, label: name })),
  { value: OTHER_CITY_VALUE, label: '其他' },
]
