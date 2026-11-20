import { getAccessToken } from './http'
import { runtime } from '../utils/runtime'

/**
 * 即时通讯的 WebSocket 连接管理（契约：`docs/api/im-v1.md`）。
 *
 * 契约要点，逐条对应下面的实现：
 * - 浏览器通过**同源**代理连接 `/api/v1/im/ws`，代理须转发 Upgrade；dev 由 `vite.config.ts`
 *   的 `/api` 代理（`ws: true`）承担，生产由同源网关承担；
 * - 连接打开后 **5 秒内**必须发一条文本帧，内容为当前 Access Token（Token **不进 URL**）；
 * - 服务端认证成功回 `{"type":"READY"}`，之后只推 `{"type":"CHANGED"}` 这种**无载荷提示**：
 *   它只表示「有事发生」，数据一律回源头（MySQL）拉取；
 * - Access Token 刷新后用新 Token 重连。这里不额外挂钩子：刷新后服务端会关闭旧的失效连接，
 *   重连时从 `getAccessToken()` 取到的就是新 Token；
 * - 断线要自动重连，退避到上限后持续重试，直到调用方 `stop()`。
 */
export type ImSocketState = 'idle' | 'connecting' | 'ready' | 'closed'

export interface ImSocketHandlers {
  /** 连接通过认证（收到 READY）：调用方应做一次同步（列表 + 未读 + 当前会话） */
  onReady: () => void
  /** 服务端提示有变化：调用方自行合并/节流后同步 */
  onChanged: () => void
  onStateChange?: (state: ImSocketState) => void
}

export interface ImSocket {
  start: () => void
  stop: () => void
  /** 当前连接状态（只读；状态变化通过 onStateChange 通知） */
  state: () => ImSocketState
}

/** 契约：5 秒内没等到 READY 视为握手失败，重连 */
const READY_TIMEOUT_MS = 5_000
/** 重连退避：1s → 2s → … → 30s 封顶，之后保持 30s 持续重试 */
const BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000]

/** 同源 ws(s) 地址：`/api` 前缀与 HTTP 请求保持一致 */
export function imSocketUrl(): string {
  const base = runtime.apiBaseUrl.replace(/\/+$/, '')
  const scheme = globalThis.location?.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${scheme}//${globalThis.location?.host ?? ''}${base}/v1/im/ws`
}

/** 只认契约定下的两种帧，其它一律忽略（服务端将来加新帧不应让页面出错） */
function frameType(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && 'type' in parsed) {
      const type = (parsed as { type?: unknown }).type
      return typeof type === 'string' ? type : null
    }
  } catch {
    return null
  }
  return null
}

export function createImSocket(handlers: ImSocketHandlers): ImSocket {
  let socket: WebSocket | null = null
  let readyTimer: ReturnType<typeof setTimeout> | null = null
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let attempt = 0
  let stopped = true
  let current: ImSocketState = 'idle'

  function setState(state: ImSocketState) {
    if (current === state) return
    current = state
    handlers.onStateChange?.(state)
  }

  function clearReadyTimer() {
    if (readyTimer !== null) {
      clearTimeout(readyTimer)
      readyTimer = null
    }
  }

  function clearRetryTimer() {
    if (retryTimer !== null) {
      clearTimeout(retryTimer)
      retryTimer = null
    }
  }

  function scheduleRetry() {
    if (stopped) return
    const delay = BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)]!
    attempt += 1
    setState('closed')
    clearRetryTimer()
    retryTimer = setTimeout(connect, delay)
  }

  function connect() {
    if (stopped || socket) return
    const token = getAccessToken()
    if (!token) {
      // 没有可用凭证（会话过期/未登录）：不反复握手，退避后重试
      scheduleRetry()
      return
    }

    clearRetryTimer()
    setState('connecting')

    let created: WebSocket
    try {
      created = new WebSocket(imSocketUrl())
    } catch {
      scheduleRetry()
      return
    }
    socket = created

    created.onopen = () => {
      // 契约：Token 作为首帧发送，绝不放在 URL 里
      created.send(token)
      clearReadyTimer()
      readyTimer = setTimeout(() => {
        // 握手超时：主动关闭，交给 onclose 走重连
        created.close()
      }, READY_TIMEOUT_MS)
    }

    created.onmessage = (event: MessageEvent) => {
      const type = frameType(event.data)
      if (type === 'READY') {
        clearReadyTimer()
        attempt = 0
        setState('ready')
        handlers.onReady()
        return
      }
      if (type === 'CHANGED') {
        handlers.onChanged()
      }
    }

    created.onclose = () => {
      clearReadyTimer()
      if (socket === created) socket = null
      scheduleRetry()
    }

    created.onerror = () => {
      // 错误之后浏览器一定会触发 onclose，重连逻辑集中在 onclose 里
    }
  }

  return {
    start() {
      if (!stopped) return
      stopped = false
      attempt = 0
      connect()
    },
    stop() {
      stopped = true
      clearReadyTimer()
      clearRetryTimer()
      const closing = socket
      socket = null
      if (closing) {
        closing.onopen = null
        closing.onmessage = null
        closing.onclose = null
        closing.onerror = null
        try {
          closing.close()
        } catch {
          // 关闭已断开的连接会抛错，忽略即可
        }
      }
      setState('idle')
    },
    state() {
      return current
    },
  }
}
