<script setup lang="ts">
import { nextTick, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { FormInstance, FormRules, InputInstance } from 'element-plus'
import { Lock, User } from '@element-plus/icons-vue'
import { useAuthStore } from '../../stores/auth'
import { demoAccounts, type DemoAccount } from '../../mocks/accounts'
import { runtime } from '../../utils/runtime'
import { ApiError } from '../../api/http'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const formRef = ref<FormInstance>()
const passwordInput = ref<InputInstance>()
const errorMessage = ref('')
const form = reactive({ loginName: '', password: '' })
const rules: FormRules = {
  loginName: [{ required: true, message: '请输入登录账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

async function selectAccount(account: DemoAccount) {
  form.loginName = account.loginName
  form.password = runtime.demoPassword
  errorMessage.value = ''
  await nextTick()
  passwordInput.value?.focus()
}

async function submit() {
  errorMessage.value = ''
  if (!await formRef.value?.validate().catch(() => false)) return
  try {
    await auth.login({ ...form })
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/dashboard'
    await router.replace(redirect)
  } catch (error) {
    errorMessage.value = loginErrorMessage(error)
    form.password = ''
    await nextTick()
    passwordInput.value?.focus()
  }
}

function loginErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 401) return '登录账号或密码错误'
  if (error instanceof ApiError && error.status === 429) return '尝试次数过多，请稍后再试'
  if (error instanceof ApiError && error.status === undefined) return '无法连接服务器，请检查网络后重试'
  return '登录失败，请稍后重试'
}
</script>

<template>
  <main class="login-page">
    <section class="login-intro">
      <div class="login-brand"><span class="brand-mark">OA</span><strong>协同办公</strong></div>
      <div class="intro-copy">
        <p class="eyebrow">企业协同办公平台</p>
        <h1>让申请、审批与组织协作<br>清晰地发生。</h1>
        <p class="lede">统一的办公入口，清楚的流程状态，可靠的权限边界。</p>
      </div>
    </section>
    <section class="login-panel">
      <div class="login-card">
        <h2>员工登录</h2><p>使用企业账号进入工作台</p>
        <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" show-icon />
        <el-form ref="formRef" :model="form" :rules="rules" label-position="top" hide-required-asterisk @submit.prevent="submit">
          <el-form-item label="登录账号" prop="loginName"><el-input v-model="form.loginName" autocomplete="username" placeholder="请输入登录账号" :prefix-icon="User" /></el-form-item>
          <el-form-item label="密码" prop="password"><el-input ref="passwordInput" v-model="form.password" type="password" show-password autocomplete="current-password" placeholder="请输入密码" :prefix-icon="Lock" @keyup.enter="submit" /></el-form-item>
          <el-button type="primary" native-type="submit" :loading="auth.submitting" class="login-button">登录</el-button>
        </el-form>
        <div v-if="runtime.showDemoAccounts" class="demo-accounts" data-testid="demo-accounts">
          <div class="demo-heading"><span>开发环境快捷账号</span></div>
          <button v-for="account in demoAccounts" :key="account.employeeNo" type="button" class="demo-account" :data-testid="`demo-${account.employeeNo}`" @click="selectAccount(account)">
            <span><strong>{{ account.label }}</strong><small>{{ account.employeeNo }}</small></span><code>{{ account.loginName }}</code>
          </button>
          <p>点击后会填入账号和仅供 Mock 使用的公开演示密码。</p>
        </div>
      </div>
    </section>
  </main>
</template>
