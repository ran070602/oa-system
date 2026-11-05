<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { getDepartmentTree, getEmployee, getEmployees } from '../../api/organization'
import type { DepartmentNode, Employee } from '../../types/organization'
import { runtime } from '../../utils/runtime'

const loading = ref(false)
const detailLoading = ref(false)
const errorMessage = ref('')
const records = ref<Employee[]>([])
const total = ref(0)
const departments = ref<DepartmentNode[]>([])
const detail = ref<Employee | null>(null)
const drawerOpen = ref(false)
const query = reactive({ page: 1, size: 10, name: '', departmentCode: '' })

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await getEmployees(query)
    records.value = result.records
    total.value = result.total
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '员工数据加载失败'
  } finally {
    loading.value = false
  }
}

async function search() {
  query.page = 1
  await load()
}

async function showDetail(id: number) {
  drawerOpen.value = true
  detailLoading.value = true
  detail.value = null
  try { detail.value = await getEmployee(id) } finally { detailLoading.value = false }
}

onMounted(async () => {
  const [departmentResult] = await Promise.allSettled([getDepartmentTree(), load()])
  if (departmentResult.status === 'fulfilled') {
    departments.value = departmentResult.value.flatMap((item) => [item, ...(item.children ?? [])])
  }
})
</script>

<template>
  <section>
    <div class="page-heading"><div><h1>员工管理</h1><p>按员工姓名和所属部门查询在职员工</p></div><el-tag v-if="runtime.apiMode === 'mock'" type="warning">15 人 Mock 数据</el-tag></div>
    <el-card shadow="never">
      <el-form :inline="true" :model="query" @submit.prevent="search">
        <el-form-item label="员工姓名"><el-input v-model="query.name" clearable placeholder="请输入姓名" /></el-form-item>
        <el-form-item label="所属部门"><el-select v-model="query.departmentCode" clearable placeholder="全部部门" style="width: 180px"><el-option v-for="department in departments" :key="department.code" :label="department.name" :value="department.code" /></el-select></el-form-item>
        <el-form-item><el-button type="primary" native-type="submit">查询</el-button><el-button @click="query.name=''; query.departmentCode=''; search()">重置</el-button></el-form-item>
      </el-form>
      <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" show-icon><el-button link @click="load">重新加载</el-button></el-alert>
      <el-table v-loading="loading" :data="records" empty-text="暂无符合条件的员工">
        <el-table-column prop="employeeNo" label="员工编号" width="120" />
        <el-table-column prop="name" label="姓名" min-width="130" />
        <el-table-column prop="departmentName" label="部门" min-width="150" />
        <el-table-column prop="positionName" label="岗位" min-width="160" />
        <el-table-column label="状态" width="100"><template #default><el-tag type="success">在职</el-tag></template></el-table-column>
        <el-table-column label="操作" width="100"><template #default="scope"><el-button link type="primary" @click="showDetail(scope.row.id)">查看</el-button></template></el-table-column>
      </el-table>
      <el-pagination v-if="total" v-model:current-page="query.page" v-model:page-size="query.size" :total="total" layout="total, sizes, prev, pager, next" class="pagination" @change="load" />
    </el-card>
    <el-drawer v-model="drawerOpen" title="员工详情" size="420px">
      <div v-loading="detailLoading"><el-descriptions v-if="detail" :column="1" border>
        <el-descriptions-item label="员工编号">{{ detail.employeeNo }}</el-descriptions-item><el-descriptions-item label="姓名">{{ detail.name }}</el-descriptions-item><el-descriptions-item label="登录账号">{{ detail.loginName || '未关联' }}</el-descriptions-item><el-descriptions-item label="部门">{{ detail.departmentName }}</el-descriptions-item><el-descriptions-item label="岗位">{{ detail.positionName }}</el-descriptions-item>
      </el-descriptions></div>
    </el-drawer>
  </section>
</template>
