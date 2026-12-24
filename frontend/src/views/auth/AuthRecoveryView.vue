<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../../stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const retrying = ref(false)
const target = computed(() => typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/')
  ? route.query.redirect
  : '/dashboard')

async function retry() {
  retrying.value = true
  try {
    const result = await auth.restoreSession()
    if (result === 'authenticated') await router.replace(target.value)
    if (result === 'anonymous') await router.replace({ path: '/login', query: { redirect: target.value } })
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <main class="auth-recovery-page">
    <a-result status="error" title="暂时无法确认登录状态" :sub-title="auth.restoreError || '请检查网络或稍后重试'">
      <template #extra>
        <a-button type="primary" :loading="retrying" @click="retry">重新尝试</a-button>
      </template>
    </a-result>
  </main>
</template>

<style scoped>
.auth-recovery-page { display: grid; min-height: 100vh; place-items: center; }
</style>
