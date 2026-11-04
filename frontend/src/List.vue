<script setup lang="ts">
import UiIcon from './UiIcon.vue'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { tasks, decisions } from './demo'
const route = useRoute(), router = useRouter()
const done = computed(() => route.params.scope === 'done')
const rows = computed(() => tasks.filter(t => Boolean(decisions.value[t.id]) === done.value))
const search = computed({ get: () => String(route.query.q ?? ''), set: q => { router.replace({query: q ? {q} : {}}) } })
const filtered = computed(() => rows.value.filter(t => t.name.includes(search.value.trim())))
</script>
<template><h1>{{ done ? '我的已办' : '我的待办' }} <em>{{ rows.length }}</em></h1><label class="search"><UiIcon name="search"/> <input v-model="search" aria-label="申请人姓名" placeholder="请输入申请人姓名"></label><div class="panel tablewrap"><table><thead><tr><th>申请标题</th><th>请假时间</th><th>提交时间</th><th>{{ done ? '办理结果' : '当前节点' }}</th></tr></thead><tbody><tr v-for="t in filtered" :key="t.id"><td><RouterLink :to="{path:'/approvals/detail/'+t.id,query:{from:route.params.scope,q:search || undefined}}">{{ t.name }}的{{ t.type }}申请</RouterLink></td><td>{{ t.dates }}</td><td>{{ t.submitted }}</td><td>{{ done ? '已同意' : t.level }}</td></tr></tbody></table><p v-if="!filtered.length" class="empty">{{ search ? '没有匹配的申请' : '暂无审批记录' }}</p><footer>共 {{ filtered.length }} 条 <em>1</em></footer></div></template>

