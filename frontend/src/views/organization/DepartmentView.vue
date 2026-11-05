<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getDepartmentTree } from '../../api/organization'
import type { DepartmentNode } from '../../types/organization'
import { runtime } from '../../utils/runtime'

const loading = ref(false)
const errorMessage = ref('')
const tree = ref<DepartmentNode[]>([])
const selected = ref<DepartmentNode | null>(null)

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    tree.value = await getDepartmentTree()
    selected.value = tree.value[0] ?? null
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '部门数据加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <section>
    <div class="page-heading"><div><h1>部门管理</h1><p>查看企业部门层级和负责人信息</p></div><el-tag v-if="runtime.apiMode === 'mock'" type="warning">Mock 数据</el-tag></div>
    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false"><el-button link @click="load">重新加载</el-button></el-alert>
    <el-card v-loading="loading" shadow="never">
      <el-empty v-if="!loading && !tree.length" description="暂无部门" />
      <div v-else class="organization-grid">
        <el-tree :data="tree" node-key="id" default-expand-all highlight-current :props="{ label: 'name', children: 'children' }" @node-click="(node: DepartmentNode) => selected = node" />
        <el-descriptions v-if="selected" title="部门信息" :column="1" border>
          <el-descriptions-item label="部门名称">{{ selected.name }}</el-descriptions-item>
          <el-descriptions-item label="部门编码">{{ selected.code }}</el-descriptions-item>
          <el-descriptions-item label="上级部门">{{ selected.parentName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="部门负责人">{{ selected.managerName || '暂未设置' }}</el-descriptions-item>
          <el-descriptions-item label="员工数量">{{ selected.employeeCount ?? '接口暂未提供' }}<span v-if="runtime.apiMode === 'mock' && selected.employeeCount !== undefined">（Mock）</span></el-descriptions-item>
        </el-descriptions>
      </div>
    </el-card>
  </section>
</template>
