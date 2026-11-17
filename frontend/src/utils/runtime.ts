/**
 * 运行时配置。
 *
 * 前端只调用真实后端接口：`/api` 由 Vite 代理到 `OA_API_PROXY_TARGET`
 * （默认 `http://127.0.0.1:8080`）。仓库不再提供运行时 Mock 模式，
 * 浏览器用例里的后端替身只存在于测试文件（`tests/e2e/support/auth.ts`）。
 */
export const runtime = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL || '/api',
}
