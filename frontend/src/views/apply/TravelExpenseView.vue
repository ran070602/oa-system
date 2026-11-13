<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { Select as ASelect, message } from 'ant-design-vue'
import { ApiError, getData, http, postData } from '../../api/http'
import { durationHoursBetween, wallClockToWire } from '../../utils/leave'

const draft = reactive({ businessType: '', start: '', end: '', requestedAmount: '', purpose: '' })
const options = [
  { value: 'CUSTOMER_VISIT', label: '客户拜访' }, { value: 'PROJECT_IMPLEMENTATION', label: '项目实施' },
  { value: 'BUSINESS_NEGOTIATION', label: '商务洽谈' }, { value: 'MEETING_TRAINING', label: '会议培训' },
  { value: 'INTERNAL_COLLABORATION', label: '内部协作' }, { value: 'OTHER', label: '其他' },
]
const draftId = ref('')
const uploading = ref(false)
const saving = ref(false)
const uploaded = ref<Array<{id: string; name: string}>>([])
const savedDrafts = ref<Array<{id: string; businessType: string; startTime: string; endTime: string; requestedAmount: number | null; purpose: string}>>([])
let requestId = crypto.randomUUID()
let snapshot = ''
const hours = computed(() => draft.start && draft.end ? durationHoursBetween(draft.start, draft.end) : 0)
async function saveDraft() {
  if (saving.value) return
  if (!draft.businessType || !draft.purpose.trim() || !draft.start || !draft.end || hours.value <= 0 || !draft.start.endsWith(':00') || !draft.end.endsWith(':00')) {
    message.error('请填写业务类型、整点出差时间和外出目的'); return
  }
  if (draft.requestedAmount && (!/^\d+(\.\d{1,2})?$/.test(draft.requestedAmount) || Number(draft.requestedAmount) <= 0)) {
    message.error('申请报销金额必须大于零，最多两位小数'); return
  }
  const content = JSON.stringify(draft)
  if (snapshot && snapshot !== content) { message.error('上次保存结果未确认，请先核实草稿，再修改内容'); return }
  snapshot = content
  saving.value = true
  try {
    const result = await postData<{id: string}>('/v1/travel-expense-drafts', { businessType: draft.businessType,
      startTime: wallClockToWire(draft.start), endTime: wallClockToWire(draft.end), requestedAmount: draft.requestedAmount || null, purpose: draft.purpose.trim(), requestId })
    draftId.value = result.id
    snapshot = ''
    message.success('已保存草稿，审批尚未开放')
    await loadDrafts()
  } catch (error) {
    if (error instanceof ApiError && error.status && error.status >= 400 && error.status < 500) { snapshot = ''; requestId = crypto.randomUUID() }
    message.error(error instanceof Error ? error.message : '草稿保存失败')
  } finally { saving.value = false }
}
async function loadDrafts() {
  try { savedDrafts.value = await getData('/v1/travel-expense-drafts') }
  catch (error) { message.error(error instanceof Error ? error.message : '加载草稿失败') }
}
async function openDraft(item: typeof savedDrafts.value[number]) {
  try {
    const files = await getData<Array<{id: string; name: string}>>(`/v1/travel-expense-drafts/${encodeURIComponent(item.id)}/attachments`)
    draft.businessType = item.businessType; draft.start = item.startTime.slice(0, 16); draft.end = item.endTime.slice(0, 16)
    draft.requestedAmount = item.requestedAmount == null ? '' : String(item.requestedAmount); draft.purpose = item.purpose
    uploaded.value = files; draftId.value = item.id
  } catch (error) { message.error(error instanceof Error ? error.message : '加载附件失败') }
}
function selectDraft(value: unknown) {
  const item = savedDrafts.value.find(d => d.id === value)
  if (item) void openDraft(item)
}
onMounted(loadDrafts)
async function download(file: {id: string; name: string}) {
  try {
    const response = await http.get<Blob>(`/v1/travel-expense-drafts/attachments/${encodeURIComponent(file.id)}`, { responseType: 'blob' })
    const url = URL.createObjectURL(response.data)
    const link = document.createElement('a'); link.href = url; link.download = file.name; link.click()
    URL.revokeObjectURL(url)
  } catch (error) { message.error(error instanceof Error ? error.message : '下载失败') }
}
async function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  if (files.length + uploaded.value.length > 5) { message.error('每笔最多上传 5 个附件'); input.value = ''; return }
  uploading.value = true
  try {
    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) { message.error(`${file.name} 超过 10 MB`); continue }
      const data = new FormData(); data.append('file', file)
      const result = await postData<{id: string}>(`/v1/travel-expense-drafts/${encodeURIComponent(draftId.value)}/attachments`, data)
      uploaded.value.push({ id: result.id, name: file.name })
    }
  } catch (error) {
    message.error('附件上传结果未确认，请核对已上传列表后再决定是否重试')
    try { uploaded.value = await getData(`/v1/travel-expense-drafts/${encodeURIComponent(draftId.value)}/attachments`) }
    catch { message.error('附件列表刷新失败，请稍后重新打开草稿核对') }
  }
  finally { uploading.value = false; input.value = '' }
}
</script>

<template>
  <section>
    <h1>差旅报销草稿</h1>
    <a-alert type="info" message="审批路径尚未确定，当前只能保存草稿和附件，不能提交审批。" show-icon />
    <a-button v-if="!draftId" @click="loadDrafts">刷新草稿列表</a-button>
    <a-select v-if="!draftId && savedDrafts.length" placeholder="打开已有草稿" :options="savedDrafts.map(item => ({ value: item.id, label: `${item.id}：${item.purpose}` }))" @change="selectDraft" />
    <a-form :model="draft" layout="vertical" @finish="saveDraft">
      <a-form-item label="业务类型" required><a-select v-model:value="draft.businessType" :options="options" :disabled="!!draftId" /></a-form-item>
      <a-form-item label="出差开始时间（北京时间）" required><a-input v-model:value="draft.start" type="datetime-local" step="3600" :disabled="!!draftId" /></a-form-item>
      <a-form-item label="出差结束时间（北京时间）" required><a-input v-model:value="draft.end" type="datetime-local" step="3600" :disabled="!!draftId" /></a-form-item>
      <a-form-item label="时长">{{ hours > 0 ? `${(hours / 24).toFixed(1)} 天` : '请选择时间' }}</a-form-item>
      <a-form-item label="申请报销金额（选填）"><a-input v-model:value="draft.requestedAmount" :disabled="!!draftId" /></a-form-item>
      <a-form-item label="外出目的" required><a-textarea v-model:value="draft.purpose" :disabled="!!draftId" /></a-form-item>
      <a-button v-if="!draftId" type="primary" html-type="submit" :loading="saving">保存草稿</a-button>
    </a-form>
    <div v-if="draftId">
      <p>草稿编号：{{ draftId }}。附件限 PDF、PNG、JPG，每个不超过 10 MB，最多 5 个。</p>
      <input type="file" accept=".pdf,.png,.jpg,.jpeg" multiple :disabled="uploading || uploaded.length >= 5" @change="upload" />
      <ul><li v-for="file in uploaded" :key="file.id"><a-button type="link" @click="download(file)">{{ file.name }}</a-button></li></ul>
    </div>
  </section>
</template>
