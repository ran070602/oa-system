import { describe, expect, it } from 'vitest'
import { ApiError } from '../src/api/http'
import {
  MISSING_LABEL,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_CODE_POINTS,
  classifyPasswordError,
  classifyProfileError,
  codePointLength,
  displayHireDate,
  displayOrMissing,
  hasPasswordErrors,
  utf8ByteLength,
  validatePasswordChange,
} from '../src/utils/profile'

const valid = {
  currentPassword: 'old-password-123456',
  newPassword: 'brand-new-password-1',
  confirmPassword: 'brand-new-password-1',
}

describe('长度口径：字符数按 code point，字节数按 UTF-8', () => {
  it('emoji 的 UTF-16 长度是 2，但字符数只有 1、UTF-8 是 4 字节', () => {
    expect('👍'.length).toBe(2)
    expect(codePointLength('👍')).toBe(1)
    expect(utf8ByteLength('👍')).toBe(4)
  })

  it('中文 1 个字 = 1 个字符 = 3 字节', () => {
    expect(codePointLength('密')).toBe(1)
    expect(utf8ByteLength('密')).toBe(3)
  })

  it('ASCII 1 个字符 = 1 字节', () => {
    expect(codePointLength('abc')).toBe(3)
    expect(utf8ByteLength('abc')).toBe(3)
  })

  it('混合字符串按真实编码累计字节', () => {
    // 3 + 4 + 2 = 9 字节
    expect(utf8ByteLength('密👍ab')).toBe(9)
    expect(codePointLength('密👍ab')).toBe(4)
  })
})

describe('改密客户端校验：必须覆盖后端的全部规则', () => {
  it('三项为空时逐字段提示', () => {
    const errors = validatePasswordChange({ currentPassword: '', newPassword: '', confirmPassword: '' })
    expect(errors.currentPassword).toBe('请输入当前密码')
    expect(errors.newPassword).toBe('请输入新密码')
    expect(errors.confirmPassword).toBe('请再次输入新密码')
    expect(hasPasswordErrors(errors)).toBe(true)
  })

  it('合法输入没有任何错误', () => {
    const errors = validatePasswordChange(valid)
    expect(errors).toEqual({})
    expect(hasPasswordErrors(errors)).toBe(false)
  })

  it('新密码 14 个字符被拦下，15 个字符通过', () => {
    const short = validatePasswordChange({
      currentPassword: 'old-password-123456',
      newPassword: 'a'.repeat(PASSWORD_MIN_CODE_POINTS - 1),
      confirmPassword: 'a'.repeat(PASSWORD_MIN_CODE_POINTS - 1),
    })
    expect(short.newPassword).toBe(`新密码至少需要 ${PASSWORD_MIN_CODE_POINTS} 个字符`)

    const ok = validatePasswordChange({
      currentPassword: 'old-password-123456',
      newPassword: 'a'.repeat(PASSWORD_MIN_CODE_POINTS),
      confirmPassword: 'a'.repeat(PASSWORD_MIN_CODE_POINTS),
    })
    expect(ok).toEqual({})
  })

  it('字符数够但 UTF-8 超过 72 字节仍被拦下（15 个中文 = 45 字节通过，25 个 = 75 字节不通过）', () => {
    const fifteen = '密'.repeat(15)
    expect(utf8ByteLength(fifteen)).toBe(45)
    expect(
      validatePasswordChange({ currentPassword: 'old-password-123456', newPassword: fifteen, confirmPassword: fifteen }),
    ).toEqual({})

    const twentyFive = '密'.repeat(25)
    expect(utf8ByteLength(twentyFive)).toBe(75)
    expect(
      validatePasswordChange({
        currentPassword: 'old-password-123456',
        newPassword: twentyFive,
        confirmPassword: twentyFive,
      }).newPassword,
    ).toBe(`新密码过长（UTF-8 编码最多 ${PASSWORD_MAX_BYTES} 字节）`)
  })

  it('emoji 按 code point 计数：15 个 emoji 是 15 个字符、60 字节，可以通过', () => {
    const emoji = '👍'.repeat(15)
    expect(codePointLength(emoji)).toBe(15)
    expect(utf8ByteLength(emoji)).toBe(60)
    expect(
      validatePasswordChange({ currentPassword: 'old-password-123456', newPassword: emoji, confirmPassword: emoji }),
    ).toEqual({})
  })

  it('两次输入不一致挂在「确认新密码」上', () => {
    const errors = validatePasswordChange({ ...valid, confirmPassword: 'brand-new-password-2' })
    expect(errors.confirmPassword).toBe('两次输入的新密码不一致')
    expect(errors.newPassword).toBeUndefined()
  })

  it('新密码与原密码相同被拦下', () => {
    const same = 'same-password-12345'
    const errors = validatePasswordChange({
      currentPassword: same,
      newPassword: same,
      confirmPassword: same,
    })
    expect(errors.newPassword).toBe('新密码不能与当前密码相同')
  })

  it('当前密码本身超过 72 字节时也提示（后端同样会拒）', () => {
    const tooLong = 'a'.repeat(73)
    const errors = validatePasswordChange({ ...valid, currentPassword: tooLong })
    expect(errors.currentPassword).toBe(`当前密码过长（UTF-8 编码最多 ${PASSWORD_MAX_BYTES} 字节）`)
  })

  it('判定顺序与后端一致：两次不一致优先于长度不足', () => {
    const errors = validatePasswordChange({
      currentPassword: 'old-password-123456',
      newPassword: 'short',
      confirmPassword: 'different',
    })
    expect(errors.confirmPassword).toBe('两次输入的新密码不一致')
    expect(errors.newPassword).toBeUndefined()
  })
})

describe('可空字段的显示口径', () => {
  it('null / undefined / 空串 / 纯空白一律显示「未维护」', () => {
    expect(MISSING_LABEL).toBe('未维护')
    expect(displayOrMissing(null)).toBe(MISSING_LABEL)
    expect(displayOrMissing(undefined)).toBe(MISSING_LABEL)
    expect(displayOrMissing('')).toBe(MISSING_LABEL)
    expect(displayOrMissing('   ')).toBe(MISSING_LABEL)
  })

  it('有值原样返回', () => {
    expect(displayOrMissing('13800000000')).toBe('13800000000')
    expect(displayOrMissing('a@b.com')).toBe('a@b.com')
  })

  it('入职日期原样展示，未维护显示「未维护」', () => {
    expect(displayHireDate('2025-01-02')).toBe('2025-01-02')
    expect(displayHireDate(null)).toBe(MISSING_LABEL)
  })
})

describe('资料接口错误归类', () => {
  it('404 → 未接通（不能退化成空资料）', () => {
    const info = classifyProfileError(new ApiError('接口不存在', 404, 'NOT_FOUND'))
    expect(info.scope).toBe('unavailable')
    expect(info.title).toBe('接口尚未接通')
  })

  it('403 → 无权限，并带上服务端原话', () => {
    const info = classifyProfileError(new ApiError('无权查看该员工资料', 403, 'FORBIDDEN'))
    expect(info.scope).toBe('permission')
    expect(info.title).toBe('没有权限查看')
    expect(info.detail).toBe('无权查看该员工资料')
  })

  it('401 → 会话失效', () => {
    const info = classifyProfileError(new ApiError('需要登录', 401, 'UNAUTHENTICATED'))
    expect(info.scope).toBe('unauthenticated')
    expect(info.title).toBe('登录状态已失效')
  })

  it('500 → 未知失败，保留服务端原话', () => {
    const info = classifyProfileError(new ApiError('数据库异常', 500, 'INTERNAL_ERROR'))
    expect(info.scope).toBe('unknown')
    expect(info.detail).toBe('数据库异常')
  })

  it('网络故障（无 status）→ 未知失败', () => {
    const info = classifyProfileError(new ApiError('无法连接服务器，请检查网络后重试'))
    expect(info.scope).toBe('unknown')
    expect(info.title).toBe('资料加载失败')
  })
})

describe('改密接口错误归类', () => {
  it('403 → 落在「当前密码」字段上', () => {
    const failure = classifyPasswordError(new ApiError('请求失败（403）', 403, 'FORBIDDEN'))
    expect(failure.field).toBe('currentPassword')
    expect(failure.message).toBe('当前密码不正确')
    expect(failure.sessionExpired).toBe(false)
  })

  it('400 → 表单级提示，并复述契约里的四条要求', () => {
    const failure = classifyPasswordError(new ApiError('请求失败（400）', 400, 'INVALID_ARGUMENT'))
    expect(failure.field).toBeUndefined()
    expect(failure.message).toContain('15 个字符')
    expect(failure.message).toContain('72 字节')
    expect(failure.sessionExpired).toBe(false)
  })

  it('401 → 标记会话失效，调用方需要清登录态', () => {
    const failure = classifyPasswordError(new ApiError('需要登录', 401, 'UNAUTHENTICATED'))
    expect(failure.sessionExpired).toBe(true)
  })

  it('500 → 保留服务端原话', () => {
    const failure = classifyPasswordError(new ApiError('修改事务失败', 500, 'INTERNAL_ERROR'))
    expect(failure.message).toBe('修改事务失败')
    expect(failure.field).toBeUndefined()
  })

  it('网络故障 → 给出通用兜底文案而不是空白提示', () => {
    const failure = classifyPasswordError(new ApiError(''))
    expect(failure.message).toBe('修改失败，请稍后重试')
  })
})
