import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { createAppRouter } from './router'
import { useAuthStore } from './stores/auth'
import { onAccessTokenRefresh, onUnauthorized } from './api/http'
import { onAuthSync } from './utils/auth-sync'
import { applyThemeCssVariables } from './theme'
// Ant Design Vue 基础重置样式。必须先于项目样式引入，
// 项目样式（index.css）随后覆盖其中的排版约定，保证存量页面观感不变。
import 'ant-design-vue/dist/reset.css'
import './assets/styles/index.css'

const app = createApp(App)
const pinia = createPinia()
const router = createAppRouter(pinia)

app.use(pinia)
app.use(router)

const auth = useAuthStore(pinia)
onAccessTokenRefresh(() => auth.refreshAccessToken())
onUnauthorized(() => {
  auth.expireSession()
  if (router.currentRoute.value.meta.requiresAuth) router.replace('/login')
})
onAuthSync(() => {
  auth.clearFromOtherTab()
  if (router.currentRoute.value.meta.requiresAuth) router.replace('/login')
})

// 把设计令牌写入 :root，供样式表用 var(--oa-*) 引用（见 src/theme/css-variables.ts）
applyThemeCssVariables()

app.mount('#app')
