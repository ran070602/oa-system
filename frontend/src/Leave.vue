<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
type Leave = { id: string; type: string; start: string; end: string; reason: string }
const key = 'oa-demo:li-ning:applications:v1'
const applications = ref<Leave[]>(JSON.parse(sessionStorage.getItem(key) ?? '[]'))
const route = useRoute()
const router = useRouter()
const type = ref('年假')
const start = ref('')
const end = ref('')
const reason = ref('')
function submit() {
  if (!start.value || end.value < start.value || !reason.value.trim()) return
  applications.value.unshift({ id:crypto.randomUUID(), type:type.value, start:start.value, end:end.value, reason:reason.value.trim() })
  sessionStorage.setItem(key, JSON.stringify(applications.value))
  router.push('/approvals/mine')
}
</script>
<template>
  <template v-if="route.path === '/leave/new'">
    <h1>请假申请</h1>
    <article class="panel leave"><form @submit.prevent="submit">
      <label>请假类型<select v-model="type"><option>年假</option><option>事假</option></select></label>
      <label>开始日期<input v-model="start" type="date" required></label>
      <label>结束日期<input v-model="end" type="date" :min="start" required></label>
      <label>请假事由<textarea v-model="reason" required></textarea></label>
      <button :disabled="!reason.trim()">提交演示申请</button>
    </form></article>
  </template>
  <template v-else>
    <h1>我的申请 <em>{{ applications.length }}</em></h1>
    <div class="panel tablewrap"><table><thead><tr><th>请假类型</th><th>请假时间</th><th>事由</th><th>状态</th></tr></thead>
      <tbody><tr v-for="item in applications" :key="item.id">
        <td>{{ item.type }}</td><td>{{ item.start }} 至 {{ item.end }}</td><td>{{ item.reason }}</td><td>已提交（演示）</td>
      </tr></tbody>
    </table><p v-if="!applications.length" class="empty">暂无申请 · <RouterLink to="/leave/new">填写请假申请</RouterLink></p></div>
  </template>
</template>
<style scoped>
.leave{max-width:640px}.leave label{display:block;margin-bottom:14px}.leave input,.leave select,.leave textarea{display:block;width:100%;font:inherit;margin-top:4px;border:1px solid #ccd6e2;border-radius:6px;padding:8px}.leave button:disabled{opacity:.55}
</style>
