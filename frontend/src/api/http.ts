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

/**
 * 整体更新（PUT）。
 * 任务协同的日报保存与日程修改是 PUT 语义（传最新 `revision`，旧版本由服务端判 409），
 * 因此与 `getData` / `postData` 一样走同一个 http 实例与拆包逻辑，不再单独造一套。
 */
export async function putData<T>(url: string, body: unknown, config?: AxiosRequestConfig): Promise<T> {
  const response = await http.put<ApiResponse<T>>(url, body, config)
  return unwrap(response.data)
}

/**
 * multipart/form-data 提交（差旅报销附件上传用）。
 * 不手动设置 Content-Type：交给浏览器/axios 生成带 boundary 的头，
 * 手写反而会让后端解析不到 `file` 部分。
 */
export async function postMultipart<T>(url: string, form: FormData, config?: AxiosRequestConfig): Promise<T> {
  const response = await http.post<ApiResponse<T>>(url, form, config)
  return unwrap(response.data)
}

/**
 * 取回**原始二进制**响应（附件下载用）。
 * 这类端点不包 ApiResponse，直接返回字节流，所以不能走 getData/unwrap。
 */
export async function getRawData(url: string, config?: AxiosRequestConfig): Promise<Blob> {
  try {
    const response = await http.get<Blob>(url, { ...config, responseType: 'blob' })
    return response.data
  } catch (error) {
    // 下载失败时后端仍可能返回 JSON 错误体；还原成可读的 ApiError 而不是抛一个空 Blob
    if (error instanceof axios.AxiosError && error.response?.data instanceof Blob) {
      const text = await error.response.data.text()
      let body: ApiResponse<unknown> | undefined
      try {
        body = JSON.parse(text) as ApiResponse<unknown>
      } catch {
        body = undefined
      }
      throw new ApiError(
        body?.message || `下载失败（${error.response.status}）`,
        error.response.status,
        body?.code,
        body?.traceId,
        body?.data,
      )
    }
    throw error
  }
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
