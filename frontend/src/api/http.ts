import axios, {
  AxiosError,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'
import type { ApiResponse } from '../types/api'
import { runtime } from '../utils/runtime'

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly traceId?: string,
    /**
     * 服务端返回的 `data` 载荷。
     * 业务错误码的字段级提示放在这里（契约：400 `INVALID_ARGUMENT` 时
     * `data.fieldErrors` 按字段给出提示），所以必须透传给调用方。
     */
    public readonly data?: unknown,
  ) {
    super(message)
  }
}

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  oaAuthRetried?: boolean
}

let accessToken: string | null = null
let unauthorizedHandler: (() => void) | null = null
let refreshHandler: (() => Promise<string>) | null = null
let refreshInFlight: Promise<string> | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function getAccessToken() {
  return accessToken
}

export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler
}

export function onAccessTokenRefresh(handler: () => Promise<string>) {
  refreshHandler = handler
}

export function createHttpClient(): AxiosInstance {
  const client = axios.create({ baseURL: runtime.apiBaseUrl, timeout: 10_000 })

  client.interceptors.request.use((config) => {
    if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
    return config
  })

  client.interceptors.response.use(undefined, async (error: AxiosError<ApiResponse<unknown>>) => {
    const config = error.config as RetryableRequestConfig | undefined
    if (error.response?.status !== 401 || !config || config.oaAuthRetried || !refreshHandler) {
      throw toApiError(error)
    }

    config.oaAuthRetried = true
    let renewedToken: string
    try {
      renewedToken = await refreshOnce()
    } catch (refreshError) {
      if (isAuthenticationFailure(refreshError)) unauthorizedHandler?.()
      throw refreshError
    }
    if (isSafeToReplay(config.method)) {
      config.headers.Authorization = `Bearer ${renewedToken}`
      return client.request(config)
    }
    throw new ApiError(
      '登录状态已恢复。为避免重复提交，请确认操作结果后再决定是否重试',
      undefined,
      'AUTH_RETRY_REQUIRED',
      error.response.data?.traceId,
    )
  })
  return client
}

export const http = createHttpClient()

// 认证客户端不安装自动刷新拦截器，防止 /auth/refresh 自己进入递归重试。
export const authHttp = axios.create({
  baseURL: runtime.apiBaseUrl,
  timeout: 10_000,
  withCredentials: true,
})

authHttp.interceptors.response.use(undefined, (error: AxiosError<ApiResponse<unknown>>) => {
  throw toApiError(error)
})

export async function getData<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await http.get<ApiResponse<T>>(url, config)
  return unwrap(response.data)
}

export async function postData<T>(url: string, body: unknown, config?: AxiosRequestConfig): Promise<T> {
  const response = await http.post<ApiResponse<T>>(url, body, config)
  return unwrap(response.data)
}

export async function authGetData<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const response = await authHttp.get<ApiResponse<T>>(url, config)
  return unwrap(response.data)
}

export async function authPostData<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const response = await authHttp.post<ApiResponse<T>>(url, body, {
    ...config,
    headers: { 'X-OA-CSRF': '1', ...config?.headers },
  })
  return unwrap(response.data)
}

export function isAuthenticationFailure(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.code === 'UNAUTHENTICATED')
}

function refreshOnce() {
  if (!refreshHandler) return Promise.reject(new ApiError('未配置认证恢复处理器'))
  if (!refreshInFlight) {
    refreshInFlight = refreshHandler().finally(() => { refreshInFlight = null })
  }
  return refreshInFlight
}

function isSafeToReplay(method?: string) {
  return ['get', 'head', 'options'].includes((method ?? 'get').toLowerCase())
}

function toApiError(error: AxiosError<ApiResponse<unknown>>) {
  const status = error.response?.status
  const body = error.response?.data
  if (!error.response) return new ApiError('无法连接服务器，请检查网络后重试')
  return new ApiError(body?.message || `请求失败（${status}）`, status, body?.code, body?.traceId, body?.data)
}

function unwrap<T>(response: ApiResponse<T>): T {
  if (response.code !== 'OK') {
    throw new ApiError(response.message, undefined, response.code, response.traceId, response.data)
  }
  return response.data
}
