import axios, { AxiosError } from 'axios'
import type { ApiResponse } from '../types/api'
import { runtime } from '../utils/runtime'

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly code?: string,
    public readonly traceId?: string,
  ) {
    super(message)
  }
}

let accessToken: string | null = null
let unauthorizedHandler: (() => void) | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function onUnauthorized(handler: () => void) {
  unauthorizedHandler = handler
}

export const http = axios.create({
  baseURL: runtime.apiBaseUrl,
  timeout: 10_000,
})

http.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
  return config
})

http.interceptors.response.use(undefined, (error: AxiosError<ApiResponse<unknown>>) => {
  const status = error.response?.status
  const body = error.response?.data
  if (status === 401) unauthorizedHandler?.()
  if (!error.response) throw new ApiError('无法连接服务器，请检查网络或后端服务')
  throw new ApiError(body?.message || `请求失败（${status}）`, status, body?.code, body?.traceId)
})

export async function getData<T>(url: string, config?: object): Promise<T> {
  const response = await http.get<ApiResponse<T>>(url, config)
  return unwrap(response.data)
}

export async function postData<T>(url: string, body: unknown): Promise<T> {
  const response = await http.post<ApiResponse<T>>(url, body)
  return unwrap(response.data)
}

function unwrap<T>(response: ApiResponse<T>): T {
  if (response.code !== 'OK') {
    throw new ApiError(response.message, undefined, response.code, response.traceId)
  }
  return response.data
}
