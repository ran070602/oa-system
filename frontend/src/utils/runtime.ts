export type ApiMode = 'mock' | 'real'

interface RuntimeSource {
  dev: boolean
  prod: boolean
  apiMode?: string
  demoAccounts?: string
  apiBaseUrl?: string
  demoPassword?: string
}

export function resolveRuntimeConfig(source: RuntimeSource) {
  const mockAllowed = source.dev && !source.prod
  return {
    apiMode: mockAllowed && source.apiMode === 'mock' ? 'mock' as const : 'real' as const,
    showDemoAccounts: mockAllowed && source.apiMode === 'mock' && source.demoAccounts === 'true',
    apiBaseUrl: source.apiBaseUrl || '/api',
    demoPassword: mockAllowed ? source.demoPassword || '' : '',
  }
}

export const runtime = resolveRuntimeConfig({
  dev: import.meta.env.DEV,
  prod: import.meta.env.PROD,
  apiMode: import.meta.env.VITE_API_MODE,
  demoAccounts: import.meta.env.VITE_ENABLE_DEMO_ACCOUNTS,
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL,
  demoPassword: import.meta.env.VITE_DEMO_PASSWORD,
})
