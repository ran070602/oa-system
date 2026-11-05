<script setup lang="ts">
import { useAuthStore } from '../../stores/auth'
import { runtime } from '../../utils/runtime'
const auth = useAuthStore()
</script>

<template>
  <section><div class="page-heading"><div><h1>工作台</h1><p>{{ auth.currentUser?.name }}，欢迎回来。</p></div></div>
    <el-alert v-if="runtime.apiMode === 'mock'" title="当前为 Mock 演示模式，页面数据没有写入后端数据库。" type="warning" :closable="false" show-icon />
    <div class="dashboard-grid">
      <el-card shadow="never"><span class="metric-label">我的待办</span><strong class="metric">—</strong><small>审批业务接口开发中</small></el-card>
      <el-card shadow="never"><span class="metric-label">我的申请</span><strong class="metric">—</strong><small>审批业务接口开发中</small></el-card>
      <el-card shadow="never"><span class="metric-label">所属部门</span><strong class="department-name">{{ auth.currentUser?.departmentName }}</strong><small>{{ auth.currentUser?.positionName }}</small></el-card>
    </div>
  </section>
</template>
