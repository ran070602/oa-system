import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as authApi from '../api/auth'
import { isAuthenticationFailure, setAccessToken } from '../api/http'
import { broadcastLogout } from '../utils/auth-sync'
import type { CurrentUser, LoginRequest } from '../types/auth'

export type AuthStatus = 'uninitialized' | 'restoring' | 'authenticated' | 'anonymous' | 'error'
export type RestoreResult = 'authenticated' | 'anonymous' | 'error'

/**
 * 退出结果。
 *
 * - `revoked`：服务端返回 200，已撤销该会话（或本轮本来就没有会话可撤）—— 才可以按「退出成功」提示。
 * - `session-invalid`：服务端返回 401，本机持有的 Refresh Cookie 不是有效凭证。
 *   **这不等于「服务端已撤销」**：它可能是会话已不存在，也可能是会话仍然有效、
 *   只是本机 Cookie 已被轮换到更后面的一代（两种情况后端都返回同一个 401，前端无法区分）。
 *   因此本机登录状态可以清理，但**不得提示「退出成功」**。
 *
 * 网络故障 / 5xx 不在这里表达：那属于「撤销结果未知」，以抛错表达，调用方必须保留登录态。
 */
export type LogoutOutcome = 'revoked' | 'session-invalid'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(null)
  const currentUser = ref<CurrentUser | null>(null)
  const status = ref<AuthStatus>('uninitialized')
  const restoreError = ref('')
  const submitting = ref(false)
  const loggingOut = ref(false)
  const isAuthenticated = computed(() => status.value === 'authenticated' && Boolean(token.value && currentUser.value))
  let restoreInFlight: Promise<RestoreResult> | null = null

  async function login(request: LoginRequest) {
    submitting.value = true
    restoreError.value = ''
    try {
      const result = await authApi.login(request)
      await establishSession(result.accessToken)
    } catch (error) {
      clearMemory('anonymous')
      throw error
    } finally {
      submitting.value = false
    }
  }

  function ensureInitialized() {
    return status.value === 'uninitialized' || status.value === 'restoring'
      ? restoreSession()
      : Promise.resolve(resultOfStatus())
  }

  function restoreSession(): Promise<RestoreResult> {
    if (restoreInFlight) return restoreInFlight
    status.value = 'restoring'
    restoreError.value = ''
    restoreInFlight = (async () => {
      try {
        const result = await authApi.refresh()
        await establishSession(result.accessToken)
        return 'authenticated'
      } catch (error) {
        if (isAuthenticationFailure(error)) {
          clearMemory('anonymous')
          return 'anonymous'
        }
        clearTokenOnly()
        status.value = 'error'
        restoreError.value = error instanceof Error ? error.message : '无法确认登录状态，请重试'
        return 'error'
      } finally {
        restoreInFlight = null
      }
    })()
    return restoreInFlight
  }

  async function refreshAccessToken() {
    const result = await authApi.refresh()
    await establishSession(result.accessToken)
    return result.accessToken
  }

  /**
   * 退出登录。三种结果分别处理，绝不把「撤销结果未知」当成退出成功：
   *
   * - 200（`revoked`）：服务端已撤销会话 → 清理内存 + 广播其他标签页；
   * - 401（`session-invalid`）：本机凭证已不可用 → 同样清理 + 广播，
   *   但返回值区别于成功，调用方必须给出「未确认服务端已撤销」的提示；
   * - 网络故障 / 5xx：撤销结果未知 → **保留登录态**并抛错，让用户能重试。
   *
   * 注意 401 分支下服务端不会写 `Set-Cookie`（异常先于写 Cookie 抛出），
   * 所以 HttpOnly 的 `oa_refresh` 仍留在浏览器里；前端无法清除它，只能如实告知用户。
   */
  async function logout(): Promise<LogoutOutcome> {
    loggingOut.value = true
    try {
      await authApi.logout()
      clearMemory('anonymous')
      broadcastLogout()
      return 'revoked'
    } catch (error) {
      if (isAuthenticationFailure(error)) {
        clearMemory('anonymous')
        broadcastLogout()
        return 'session-invalid'
      }
      throw error
    } finally {
      loggingOut.value = false
    }
  }

  function expireSession() {
    clearMemory('anonymous')
  }

  function clearFromOtherTab() {
    clearMemory('anonymous')
  }

  async function establishSession(accessToken: string) {
    token.value = accessToken
    setAccessToken(accessToken)
    try {
      currentUser.value = await authApi.getCurrentUser(accessToken)
      status.value = 'authenticated'
      restoreError.value = ''
    } catch (error) {
      clearMemory(isAuthenticationFailure(error) ? 'anonymous' : 'error')
      if (!isAuthenticationFailure(error)) {
        restoreError.value = error instanceof Error ? error.message : '获取员工身份失败，请重试'
      }
      throw error
    }
  }

  function clearTokenOnly() {
    token.value = null
    setAccessToken(null)
  }

  function clearMemory(nextStatus: AuthStatus) {
    clearTokenOnly()
    currentUser.value = null
    status.value = nextStatus
    if (nextStatus !== 'error') restoreError.value = ''
  }

  function resultOfStatus(): RestoreResult {
    if (status.value === 'authenticated') return 'authenticated'
    if (status.value === 'error') return 'error'
    return 'anonymous'
  }

  return {
    token, currentUser, status, restoreError, submitting, loggingOut, isAuthenticated,
    login, logout, ensureInitialized, restoreSession, refreshAccessToken, expireSession, clearFromOtherTab,
  }
})
