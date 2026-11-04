<script setup lang="ts">
import UiIcon from './UiIcon.vue'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { tasks, approve, decisions } from './demo'
const route = useRoute(), router = useRouter()
const task = computed(() => tasks.find(t => t.id === route.params.id))
const decision = computed(() => decisions.value[String(route.params.id)])
const opinion = ref('')
const source = route.query.from === 'done' ? 'done' : 'todo'
const back = {path:'/approvals/'+source,query:{q:route.query.q}}
async function submit() {
  if (!task.value || decision.value) return
  approve(task.value.id, opinion.value)
  await router.push(back)
}
</script>
<template><RouterLink class="back-link" :to="back"><UiIcon name="back"/>返回我的{{source === 'todo' ? '待办' : '已办'}}</RouterLink><template v-if="task"><h1>{{task.name}}的{{task.type}}申请 <strong>{{decision ? (task.first ? '已通过' : '等待二级审批') : '待我审批'}}</strong></h1><div class="grid"><article class="panel"><h2>申请信息</h2><dl><template v-for="[label,value] in [['申请人',task.name],['请假类型',task.type],['请假时间','2026年'+task.dates],['请假事由',task.reason]]" :key="label"><dt>{{label}}</dt><dd>{{value}}</dd></template></dl><h2><label for="opinion">审批意见</label></h2><p v-if="decision">{{decision.opinion || '未填写意见'}}</p><form v-else @submit.prevent="submit"><textarea id="opinion" v-model="opinion" placeholder="请输入审批意见（可选）"/><button>同意申请</button></form></article><article class="panel"><h2>审批进度</h2><ol><li><b>{{task.name}}　提交申请</b><small>{{task.submitted}}</small></li><li v-if="task.first"><b>{{task.first}}　一级审批 · 已同意</b><small>{{task.firstTime}}</small></li><li :class="{pending:!decision}"><b>李宁　{{task.level}} · {{decision ? '已同意' : '待你处理'}}</b><small v-if="decision">{{decision.time}}</small></li><li class="pending" v-if="decision && !task.first">二级审批 · 待处理</li></ol></article></div></template><h1 v-else>未找到该申请</h1></template>

