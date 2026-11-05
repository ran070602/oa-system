<script setup lang="ts">
import { useAuthStore } from '../../stores/auth'
const auth = useAuthStore()
</script>

<template><section><div class="page-heading"><div><h1>个人中心</h1><p>当前登录员工的服务端身份信息</p></div></div><el-descriptions :column="2" border><el-descriptions-item label="员工编号">{{ auth.currentUser?.employeeNo }}</el-descriptions-item><el-descriptions-item label="姓名">{{ auth.currentUser?.name }}</el-descriptions-item><el-descriptions-item label="部门">{{ auth.currentUser?.departmentName }}</el-descriptions-item><el-descriptions-item label="岗位">{{ auth.currentUser?.positionName }}</el-descriptions-item><el-descriptions-item label="角色" :span="2"><el-tag v-for="role in auth.currentUser?.roles" :key="role" class="role-tag">{{ role }}</el-tag></el-descriptions-item></el-descriptions></section></template>
