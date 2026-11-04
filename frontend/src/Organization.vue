<script setup lang="ts">
import { useRoute } from 'vue-router'
const route = useRoute()
const departments = ['人力资源部', '运营部']
const employees = [
  { name:'李宁', department:'人力资源部' },
  { name:'张敏', department:'运营部' },
  { name:'王晨', department:'运营部' },
]
</script>
<template>
  <template v-if="route.path.endsWith('/employees')">
    <h1>员工管理</h1><div class="panel"><table>
      <thead><tr><th>员工姓名</th><th>所属部门</th></tr></thead>
      <tbody><tr v-for="employee in employees" :key="employee.name"><td>{{ employee.name }}</td><td>{{ employee.department }}</td></tr></tbody>
    </table></div>
  </template>
  <template v-else>
    <h1>部门管理</h1><div class="panel"><table>
      <thead><tr><th>部门名称</th><th>演示员工数</th></tr></thead>
      <tbody><tr v-for="department in departments" :key="department"><td>{{ department }}</td><td>{{ employees.filter(e => e.department === department).length }}</td></tr></tbody>
    </table></div>
  </template>
</template>
