import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import * as authApi from '../api/auth'
import { setAccessToken } from '../api/http'
import type { CurrentUser, LoginRequest } from '../types/auth'

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(null)
  const currentUser = ref<CurrentUser | null>(null)
  const submitting = ref(false)
  const isAuthenticated = computed(() => Boolean(token.value && currentUser.value))

  async function login(request: LoginRequest) {
    submitting.value = true
    try {
      const result = await authApi.login(request)
      token.value = result.accessToken
      setAccessToken(result.accessToken)
      currentUser.value = await authApi.getCurrentUser(result.accessToken)
    } catch (error) {
      clearSession()
      throw error
    } finally {
      submitting.value = false
    }
  }

  function clearSession() {
    token.value = null
    currentUser.value = null
    setAccessToken(null)
  }

  return { token, currentUser, submitting, isAuthenticated, login, logout: clearSession, expireSession: clearSession }
})
