import { ApiError } from '../api/http'
import type { ChangePasswordRequest } from '../types/auth'

/**
 * 个人中心的纯逻辑：显示取值、改密校验、错误归类。
 *
 * 刻意与组件分开：这些规则直接对应后端契约（`docs/api/personal-center-v1.md`），
 * 全部可以用单测锁死，不需要起浏览器。
 */

/** 契约：新密码至少 15 个 **Unicode 字符**（code point，不是 UTF-16 单元） */
export const PASSWORD_MIN_CODE_POINTS = 15

/** 契约：新密码与原密码的 UTF-8 编码都最多 72 字节（BCrypt 限制） */
export const PASSWORD_MAX_BYTES = 72

/** 未维护字段的统一显示文案。契约禁止用部门负责人/审批人代填，所以只能是这四个字 */
export const MISSING_LABEL = '未维护'

export type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword'

export interface PasswordChangeErrors {
  currentPassword?: string
  newPassword?: string
  confirmPassword?: string
}

/** 按 Unicode 字符数计长度：`'👍👍'.length === 4`，但字符数是 2 */
export function codePointLength(value: string): number {
  return Array.from(value).length
}

/** UTF-8 字节长度。后端用 `getBytes(UTF_8).length` 判定 72 字节上限，这里必须一致 */
export function utf8ByteLength(value: string): number {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(value).length
  // 兜底（极老运行时）：按 UTF-8 规则手工累计
  let bytes = 0
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code < 0x10000) bytes += 3
    else bytes += 4
  }
  return bytes
}

/**
 * 改密的**客户端**校验。
 *
 * 必须在这里拦住全部规则：后端对不合规的输入统一抛裸 `400`（`ResponseStatusException`，
 * 不带字段信息），前端拿不到「到底哪条不合格」。所以客户端校验是主要提示来源，
 * 服务端的 400 只作为兜底。
 *
 * 校验顺序与后端的判断顺序一致，保证同样输入得到同样的结论。
 */
export function validatePasswordChange(input: ChangePasswordRequest): PasswordChangeErrors {
  const errors: PasswordChangeErrors = {}
  const { currentPassword, newPassword, confirmPassword } = input

  if (!currentPassword) errors.currentPassword = '请输入当前密码'
  else if (utf8ByteLength(currentPassword) > PASSWORD_MAX_BYTES) {
    errors.currentPassword = `当前密码过长（UTF-8 编码最多 ${PASSWORD_MAX_BYTES} 字节）`
  }

  if (!newPassword) {
    errors.newPassword = '请输入新密码'
  } else if (newPassword !== confirmPassword) {
    // 与后端一致：两次不一致优先于长度判定
    errors.confirmPassword = '两次输入的新密码不一致'
  } else if (newPassword === currentPassword) {
    errors.newPassword = '新密码不能与当前密码相同'
  } else if (codePointLength(newPassword) < PASSWORD_MIN_CODE_POINTS) {
    errors.newPassword = `新密码至少需要 ${PASSWORD_MIN_CODE_POINTS} 个字符`
  } else if (utf8ByteLength(newPassword) > PASSWORD_MAX_BYTES) {
    errors.newPassword = `新密码过长（UTF-8 编码最多 ${PASSWORD_MAX_BYTES} 字节）`
  }

  if (!confirmPassword) errors.confirmPassword = '请再次输入新密码'
  return errors
}

/** 有任何一条校验未过就不该发请求 */
export function hasPasswordErrors(errors: PasswordChangeErrors): boolean {
  return Object.values(errors).some(Boolean)
}

/**
 * 可空字段的显示值。
 *
 * 空字符串也算未维护：契约里未维护是 `null`，但把 `''` 当成有值会渲染出一片空白，
 * 反而看不出是「没有数据」还是「渲染坏了」。
 */
export function displayOrMissing(value: string | null | undefined): string {
  const text = (value ?? '').trim()
  return text || MISSING_LABEL
}

/** 入职日期：契约是 `YYYY-MM-DD` 日历日期字符串，原样展示，未维护显示「未维护」 */
export function displayHireDate(value: string | null | undefined): string {
  return displayOrMissing(value)
}

export type ProfileErrorScope = 'unavailable' | 'permission' | 'unauthenticated' | 'unknown'

export interface ProfileErrorInfo {
  scope: ProfileErrorScope
  title: string
  detail: string
  status?: number
}

const statusOf = (error: unknown): number | undefined =>
  error instanceof ApiError ? error.status : undefined

/** 资料接口的错误归类。404 必须显示为「未接通」，绝不退化成空资料 */
export function classifyProfileError(error: unknown): ProfileErrorInfo {
  const status = statusOf(error)
  const message = error instanceof Error && error.message ? error.message : ''

  if (status === 404) {
    return {
      scope: 'unavailable',
      title: '接口尚未接通',
      detail: '后端还没有提供「本人资料」接口（404），本页暂时没有可展示的真实资料。',
      status,
    }
  }
  if (status === 403) {
    return {
      scope: 'permission',
      title: '没有权限查看',
      detail: message || '当前账号没有查看本人资料的权限。',
      status,
    }
  }
  if (status === 401) {
    return {
      scope: 'unauthenticated',
      title: '登录状态已失效',
      detail: '请重新登录后再查看本人资料。',
      status,
    }
  }
  return {
    scope: 'unknown',
    title: '资料加载失败',
    detail: message || '请稍后重试；若持续失败，请联系管理员。',
    status,
  }
}

export interface PasswordFailure {
  /** 有值时把提示挂到对应输入框 */
  field?: PasswordField
  message: string
  /** 会话已不可用：调用方需要清登录态并回到登录页 */
  sessionExpired: boolean
}

/**
 * 改密接口的错误归类。
 *
 * | HTTP | 含义 | 落位 |
 * | --- | --- | --- |
 * | 403 `FORBIDDEN` | 当前密码错误 | 「当前密码」输入框下 |
 * | 400 `INVALID_ARGUMENT` | 不合规（后端不说是哪条） | 表单顶部总体提示 |
 * | 401 `UNAUTHENTICATED` | 会话失效 | 清登录态并回登录页 |
 * | 其他 / 网络 | 未知失败 | 表单顶部，附服务端原话 |
 */
export function classifyPasswordError(error: unknown): PasswordFailure {
  const status = statusOf(error)
  const message = error instanceof Error && error.message ? error.message : ''

  if (status === 403) {
    return { field: 'currentPassword', message: '当前密码不正确', sessionExpired: false }
  }
  if (status === 400) {
    return {
      message: `新密码不符合要求：至少 ${PASSWORD_MIN_CODE_POINTS} 个字符、不超过 ${PASSWORD_MAX_BYTES} 字节、不与当前密码相同、两次输入一致。`,
      sessionExpired: false,
    }
  }
  if (status === 401) {
    return { message: '登录状态已失效，请重新登录', sessionExpired: true }
  }
  return {
    message: message || '修改失败，请稍后重试',
    sessionExpired: false,
  }
}
