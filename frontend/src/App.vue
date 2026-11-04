<script setup lang="ts">
import UiIcon from './UiIcon.vue'
import { useRoute } from 'vue-router'
const route = useRoute()
const groups = [
  { name: '办公审批', links: [
    ['我的待办', '/approvals/todo', 'clipboard'],
    ['我的申请', '/approvals/mine', 'document'],
    ['我的已办', '/approvals/done', 'done'],
    ['请假申请', '/leave/new', 'calendar'],
  ] },
  { name: '组织管理', links: [
    ['员工管理', '/organization/employees', 'user'],
    ['部门管理', '/organization/departments', 'organization'],
  ] },
] as const
</script>
<template>
  <RouterView v-if="route.path === '/login'"/>
  <div v-else class="shell">
    <aside>
      <div class="brand"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><path fill="#087aff" d="M1 12 25 1v19L1 31z"/><path fill="#004ee7" d="m1 12 30 10V6L15 14z"/></svg>协同办公</div>
      <div v-for="group in groups" :key="group.name">
        <small>{{ group.name }}</small>
        <nav>
          <RouterLink v-for="[text, path, icon] in group.links" :key="path" :to="path"
            :class="{active: route.path === path || (route.params.id && path === '/approvals/' + (route.query.from === 'done' ? 'done' : 'todo'))}">
            <UiIcon :name="icon"/>{{ text }}
          </RouterLink>
        </nav>
      </div>
    </aside>
    <main>
      <header><b class="demo">演示数据</b><span class="profile-icon"><UiIcon name="user"/></span>李宁（演示员工）<RouterLink to="/login">返回登录页</RouterLink></header>
      <section class="content"><RouterView :key="route.path"/></section>
    </main>
  </div>
</template>


