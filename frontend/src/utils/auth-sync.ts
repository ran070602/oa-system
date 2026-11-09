export type AuthSyncEvent = { type: 'logout' }

const channelName = 'oa-auth-session'
let channel: BroadcastChannel | null = null

function getChannel() {
  if (typeof BroadcastChannel === 'undefined') return null
  channel ??= new BroadcastChannel(channelName)
  return channel
}

export function broadcastLogout() {
  getChannel()?.postMessage({ type: 'logout' } satisfies AuthSyncEvent)
}

export function onAuthSync(listener: (event: AuthSyncEvent) => void) {
  const authChannel = getChannel()
  if (!authChannel) return () => undefined
  const receive = (message: MessageEvent<AuthSyncEvent>) => {
    if (message.data?.type === 'logout') listener(message.data)
  }
  authChannel.addEventListener('message', receive)
  return () => authChannel.removeEventListener('message', receive)
}
