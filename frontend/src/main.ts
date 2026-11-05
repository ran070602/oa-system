import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { createAppRouter } from './router'
import { useAuthStore } from './stores/auth'
import { onUnauthorized } from './api/http'
import './assets/styles/index.css'

const app = createApp(App)
const pinia = createPinia()
const router = createAppRouter(pinia)

app.use(pinia)
app.use(router)

onUnauthorized(() => {
  useAuthStore(pinia).expireSession()
  if (router.currentRoute.value.meta.requiresAuth) router.push('/login')
})

app.mount('#app')
