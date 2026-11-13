<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { Select as ASelect, message, Modal } from 'ant-design-vue'
import { submitTrip } from '../../api/business-trip'
import { ApiError } from '../../api/http'
import { beijingNowWallClock, durationHoursBetween, wallClockToWire } from '../../utils/leave'

const form = reactive({ businessType: '', departureCity: '', destinationCity: '', start: '', end: '', estimatedAmount: '', purpose: '', remark: '' })
const choices = [
  { value: 'CUSTOMER_VISIT', label: '客户拜访' }, { value: 'PROJECT_IMPLEMENTATION', label: '项目实施' },
  { value: 'BUSINESS_NEGOTIATION', label: '商务洽谈' }, { value: 'MEETING_TRAINING', label: '会议培训' },
  { value: 'INTERNAL_COLLABORATION', label: '内部协作' }, { value: 'OTHER', label: '其他' },
]
const sending = ref(false)
const receipt = ref('')
let requestId = crypto.randomUUID()
let snapshot = ''
const hours = computed(() => form.start && form.end ? durationHoursBetween(form.start, form.end) : 0)
const days = computed(() => (hours.value / 24).toFixed(1))
async function submit() {
  if (!form.businessType || !form.departureCity.trim() || !form.destinationCity.trim() || !form.purpose.trim() || !form.start || !form.end) {
    message.error('请填写必填信息'); return
  }
  if (!form.start.endsWith(':00') || !form.end.endsWith(':00') || hours.value <= 0 || form.start < beijingNowWallClock()) {
    message.error('请选择未来的整点时间，结束时间须晚于开始时间'); return
  }
  if (form.estimatedAmount && (!/^\d+(\.\d{1,2})?$/.test(form.estimatedAmount) || Number(form.estimatedAmount) <= 0)) {
    message.error('预计报销必须大于零，最多两位小数'); return
  }
  const content = JSON.stringify(form)
  if (snapshot && snapshot !== content) {
    message.error('上次提交结果未确认，请先核实申请记录，再修改表单')
    return
  }
  snapshot = content
  sending.value = true
  try {
    const result = await submitTrip({ businessType: form.businessType, departureCity: form.departureCity.trim(), destinationCity: form.destinationCity.trim(),
      startTime: wallClockToWire(form.start), endTime: wallClockToWire(form.end), estimatedAmount: form.estimatedAmount || null,
      purpose: form.purpose.trim(), remark: form.remark.trim() || null, requestId })
    receipt.value = result.applicationId
    snapshot = ''
    requestId = crypto.randomUUID()
    Modal.success({ title: '出差申请已提交', content: `申请编号：${result.applicationId}` })
  } catch (error) {
    if (error instanceof ApiError && error.status && error.status >= 400 && error.status < 500) { snapshot = ''; requestId = crypto.randomUUID() }
    message.error(error instanceof Error ? error.message : '提交失败，请重试')
  } finally { sending.value = false }
}
</script>

<template>
  <section>
    <h1>出差申请</h1>
    <a-alert v-if="receipt" type="success" :message="`申请编号：${receipt}`" show-icon />
    <a-form :model="form" layout="vertical" @finish="submit">
      <a-form-item label="业务类型" required><a-select v-model:value="form.businessType" :options="choices" /></a-form-item>
      <a-form-item label="出发城市" required><a-input v-model:value="form.departureCity" maxlength="255" /></a-form-item>
      <a-form-item label="目的城市" required><a-input v-model:value="form.destinationCity" maxlength="255" /></a-form-item>
      <a-form-item label="开始时间（北京时间）" required><a-input v-model:value="form.start" type="datetime-local" step="3600" /></a-form-item>
      <a-form-item label="结束时间（北京时间）" required><a-input v-model:value="form.end" type="datetime-local" step="3600" /></a-form-item>
      <a-form-item label="出差时长">{{ hours > 0 ? `${days} 天` : '请选择时间' }}</a-form-item>
      <a-form-item label="预计报销（选填）"><a-input v-model:value="form.estimatedAmount" /></a-form-item>
      <a-form-item label="出差目的" required><a-textarea v-model:value="form.purpose" /></a-form-item>
      <a-form-item label="事由备注（选填）"><a-textarea v-model:value="form.remark" /></a-form-item>
      <a-button type="primary" html-type="submit" :loading="sending">提交申请</a-button>
    </a-form>
  </section>
</template>
