<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { Timeline as ATimeline, TimelineItem as ATimelineItem, Modal, message } from 'ant-design-vue'
import { decideTrip, getDoneTrips, getTrip, getTrips, withdrawTrip } from '../../api/business-trip'
import type { BusinessTripDetail, BusinessTripSummary } from '../../api/business-trip'

const scope = ref<'mine' | 'todo' | 'done'>('mine')
const rows = ref<BusinessTripSummary[]>([])
const detail = ref<BusinessTripDetail | null>(null)
const loading = ref(false)
const error = ref('')
const page = ref(1)
const total = ref(0)
const comment = ref('')
const working = ref(false)
const statusLabel: Record<string, string> = { PENDING: '审批中', APPROVED: '已同意', REJECTED: '已驳回', WITHDRAWN: '已撤回' }
const actionLabel: Record<string, string> = { SUBMIT: '提交申请', APPROVE: '同意', REJECT: '驳回', WITHDRAW: '撤回' }
async function load() {
  loading.value = true; error.value = ''
  try {
    if (scope.value === 'done') {
      const result = await getDoneTrips(page.value, 20)
      rows.value = result.records.map(item => ({ ...item.application, taskId: item.taskId, handledAction: item.action }))
      total.value = result.total
    } else {
      const result = await getTrips(scope.value, page.value, 20); rows.value = result.records; total.value = result.total
    }
  }
  catch (failure) { rows.value = []; total.value = 0; detail.value = null; error.value = failure instanceof Error ? failure.message : '加载失败' }
  finally { loading.value = false }
}
async function show(id: string) {
  try { detail.value = await getTrip(id); comment.value = '' }
  catch (failure) { message.error(failure instanceof Error ? failure.message : '无法查看详情') }
}
async function decide(action: 'APPROVE' | 'REJECT') {
  if (working.value || !detail.value?.currentTaskId) return
  if (action === 'REJECT' && !comment.value.trim()) { message.error('请填写驳回意见'); return }
  if (action === 'REJECT') {
    Modal.confirm({ title: '确认驳回出差申请？', content: '驳回后申请流程将结束。', okType: 'danger', onOk: () => executeDecision(action) })
    return
  }
  await executeDecision(action)
}
async function executeDecision(action: 'APPROVE' | 'REJECT') {
  if (working.value || !detail.value?.currentTaskId) return
  const id = detail.value.application.applicationId
  working.value = true
  try { await decideTrip(detail.value.currentTaskId, action, comment.value); message.success('办理成功'); await load(); await show(id) }
  catch (failure) { message.error(failure instanceof Error ? failure.message : '办理失败'); await load(); await show(id) }
  finally { working.value = false }
}
function withdraw() {
  if (!detail.value) return
  const id = detail.value.application.applicationId
  Modal.confirm({ title: '确认撤回出差申请？', onOk: async () => {
    working.value = true
    try { await withdrawTrip(id); message.success('已撤回'); await load(); await show(id) }
    catch (failure) { message.error(failure instanceof Error ? failure.message : '撤回失败'); await load(); await show(id) }
    finally { working.value = false }
  } })
}
onMounted(load)
</script>

<template>
  <section>
    <h1>出差审批</h1>
    <a-radio-group v-model:value="scope" @change="page = 1; detail = null; load()">
      <a-radio-button value="mine">我的出差申请</a-radio-button>
      <a-radio-button value="todo">待我处理</a-radio-button>
      <a-radio-button value="done">我已处理</a-radio-button>
    </a-radio-group>
    <a-alert v-if="error" type="error" :message="error" show-icon><template #action><a-button @click="load">重试</a-button></template></a-alert>
    <a-spin :spinning="loading">
      <a-list :data-source="rows" :locale="{ emptyText: '暂无数据' }">
        <template #renderItem="{ item }"><a-list-item><a-button type="link" @click="show(item.applicationId)">{{ item.applicantName }}：{{ item.departureCity }} → {{ item.destinationCity }}（{{ statusLabel[item.status] ?? '未知状态' }}）{{ item.handledAction ? ` · 本人${actionLabel[item.handledAction] ?? '已处理'}` : '' }}</a-button></a-list-item></template>
      </a-list>
      <a-pagination v-model:current="page" :total="total" :page-size="20" @change="load" />
    </a-spin>
    <a-card v-if="detail" title="出差详情">
      <p>{{ detail.application.departureCity }} → {{ detail.application.destinationCity }}</p>
      <p>{{ detail.application.startTime }} 至 {{ detail.application.endTime }}</p>
      <p>出差目的：{{ detail.application.purpose }}</p>
      <p>预计报销：{{ detail.estimatedAmount ?? '未填写' }}</p>
      <p>备注：{{ detail.remark || '未填写' }}</p>
      <a-timeline><a-timeline-item v-for="event in detail.history" :key="`${event.action}-${event.occurredAt}`">{{ event.actorName }} · {{ actionLabel[event.action] ?? '未知操作' }} · {{ event.occurredAt }} {{ event.comment }}</a-timeline-item></a-timeline>
      <a-textarea v-if="detail.allowedActions.includes('APPROVE')" v-model:value="comment" placeholder="审批意见（驳回必填）" />
      <a-space>
        <a-button v-if="detail.allowedActions.includes('APPROVE')" type="primary" :disabled="working" @click="decide('APPROVE')">同意</a-button>
        <a-button v-if="detail.allowedActions.includes('REJECT')" danger :disabled="working" @click="decide('REJECT')">驳回</a-button>
        <a-button v-if="detail.allowedActions.includes('WITHDRAW')" danger :disabled="working" @click="withdraw">撤回</a-button>
      </a-space>
    </a-card>
  </section>
</template>
