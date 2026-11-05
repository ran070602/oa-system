<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowDown } from '@element-plus/icons-vue'
import { useAuthStore } from '../stores/auth'
import { runtime } from '../utils/runtime'
import { visibleNavigation } from '../router/navigation'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const menus = computed(() => visibleNavigation(auth.currentUser?.roles ?? []))

function logout() {
  auth.logout()
  router.replace('/login')
}
</script>

<template>
  <el-container class="app-shell">
    <el-aside width="224px" class="app-sidebar">
      <div class="brand"><span class="brand-mark">OA</span><strong>协同办公</strong></div>
      <el-menu :default-active="route.path" router>
        <template v-for="item in menus" :key="item.path">
          <el-sub-menu v-if="item.children?.length" :index="item.path">
            <template #title><el-icon><component :is="item.icon" /></el-icon><span>{{ item.label }}</span></template>
            <el-menu-item v-for="child in item.children" :key="child.path" :index="child.path">{{ child.label }}</el-menu-item>
          </el-sub-menu>
          <el-menu-item v-else :index="item.path"><el-icon><component :is="item.icon" /></el-icon><span>{{ item.label }}</span></el-menu-item>
        </template>
      </el-menu>
    </el-aside>
    <el-container>
      <el-header class="app-header">
        <div><el-tag v-if="runtime.apiMode === 'mock'" type="warning" effect="plain">Mock 模式</el-tag></div>
        <el-dropdown>
          <button class="user-trigger"><span class="avatar">{{ auth.currentUser?.name.slice(0, 1) }}</span><span>{{ auth.currentUser?.name }}</span><el-icon><ArrowDown /></el-icon></button>
          <template #dropdown><el-dropdown-menu><el-dropdown-item @click="router.push('/profile')">个人中心</el-dropdown-item><el-dropdown-item divided @click="logout">退出登录</el-dropdown-item></el-dropdown-menu></template>
        </el-dropdown>
      </el-header>
      <el-main class="app-main">
        <el-breadcrumb separator="/"><el-breadcrumb-item>协同办公</el-breadcrumb-item><el-breadcrumb-item>{{ route.meta.title }}</el-breadcrumb-item></el-breadcrumb>
        <div class="page-content"><RouterView /></div>
      </el-main>
    </el-container>
  </el-container>
</template>
