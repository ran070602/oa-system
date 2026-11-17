<script setup lang="ts">
/**
 * 差旅报销（`/apply/travel-expense`）。
 *
 * 排版与「请假申请」(`LeaveApplyView.vue`) 对齐：页头 → 提示条 → 单卡片表单 →
 * 两列起止时间 → 只读回显 → 说明 + 字节计数 → 底部主/次按钮。**不修改请假页面。**
 *
 * 校验展示口径与请假页一致：**红字只在字段被交互过、或点过提交之后出现**，
 * `:help` / `:validate-status` 只绑定显式累积的 `fieldErrors`，进页面不飘红。
 *
 * ## 与后端的分工（后端 `modules/travel`，前端不改接口设计）
 * - `POST /v1/travel-expense-drafts` 保存报销单，返回 `{id}`；
 * - `POST /v1/travel-expense-drafts/{id}/attachments` 上传凭证（**必须带 draftId**）；
 * - `POST /v1/travel-expenses` 提交审批，body `{draftId, requestId}`。
 *
 * 因此凭证附件的交互只能是「**先保存、再上传**」：保存拿到单号后附件字段才解锁。
 * 页面不出现「草稿」字样，也**不摆**「我的报销草稿」列表 —— 凭证附件只是本表单的一个字段。
 *
 * 审批规则：**单级审批，只有部门负责人**（已确认的验收条件：71/72/73 小时都只产生一级待办、不产生总部待办），
 * 与请假/出差「按时长追加二级」的规则**不同**；审批人由后端解析，前端不参与；
 * 若后端审批端点尚未部署，页面如实提示「审批接口尚未接通」，绝不假装已提交。
 */
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { FormInstance } from 'ant-design-vue'
import { message } from 'ant-design-vue'
import OaPageHero from '../../components/OaPageHero.vue'
import {
  createExpenseDraft,
  downloadExpenseAttachment,
  getExpenseAttachments,
  submitTravelExpense,
  uploadExpenseAttachment,
} from '../../api/travel'
import type { ExpenseAttachment, ExpenseDraftRequest, ExpenseReceipt } from '../../types/travel'
import {
  ATTACHMENT_MAX_COUNT,
  TRIP_TYPE_OPTIONS,
  buildRequestId,
  classifyTravelError,
  durationHoursBetween,
  formatAmount,
  formatBytes,
  formatTripDuration,
  normalizeWall,
  toWholeHourPickerValue,
  utf8ByteLength,
  validateAttachmentLocal,
  validateExpenseDraft,
  wallClockToWire,
} from '../../utils/travel'
import type { TravelErrorInfo } from '../../utils/travel'

defineOptions({ name: 'TravelExpenseApplyView' })

const router = useRouter()

/* ------------------------------- 表单状态 ------------------------------- */

const formRef = ref<FormInstance>()

const draft = reactive({
  businessType: '',
  startValue: '',
  endValue: '',
  requestedAmount: null as number | string | null,
  purpose: '',
})

/** 字段级错误：只在这里显式累积（本地提交校验 + 服务端 fieldErrors），初始为空 → 进页面不飘红 */
const fieldErrors = ref<Record<string, string>>({})

const submitting = ref(false)
const savingApproval = ref(false)
const formAlert = ref<TravelErrorInfo | null>(null)

/** 已保存的报销单号。它存在时表单锁定，附件字段解锁 */
const savedId = ref('')
const receipt = ref<ExpenseReceipt | null>(null)

/** 保存用的幂等键（内容不变则沿用），以及提交审批用的幂等键 */
let saveRequestId = buildRequestId()
let saveSnapshot = ''
let approvalRequestId = ''

const startWall = computed(() => normalizeWall(draft.startValue))
const endWall = computed(() => normalizeWall(draft.endValue))
const durationHours = computed(() =>
  startWall.value && endWall.value ? durationHoursBetween(startWall.value, endWall.value) : 0,
)
const purposeBytes = computed(() => utf8ByteLength(draft.purpose))

/** 保存后不再允许改表单：后端没有「更新报销单」端点，允许编辑会造成「改了但没保存」的错觉 */
const formLocked = computed(() => Boolean(savedId.value))

function currentIssues() {
  return validateExpenseDraft({
    businessType: draft.businessType,
    startWall: startWall.value,
    endWall: endWall.value,
    requestedAmount: draft.requestedAmount,
    purpose: draft.purpose,
  })
}

function clearFieldError(field: string) {
  if (!fieldErrors.value[field]) return
  const next = { ...fieldErrors.value }
  delete next[field]
  fieldErrors.value = next
}

/**
 * 日期控件的值收敛到整点。
 * 后端要求分/秒/纳秒为 0；面板初值可能带着「当前分钟」，不收敛就会出现
 * 「显示 17:00、实际提交 17:31」的矛盾。
 */
function onPickerChange(field: 'startValue' | 'endValue', value: string) {
  draft[field] = toWholeHourPickerValue(value)
  clearFieldError(field === 'startValue' ? 'startTime' : 'endTime')
}

function disabledTime() {
  const nonZero = () => Array.from({ length: 60 }, (_, i) => i).filter((v) => v !== 0)
  return { disabledMinutes: nonZero, disabledSeconds: nonZero }
}

/** 空值放行给 required 规则；非空才检查业务规则，避免同一字段两条重复提示 */
function validatorFor(field: keyof ReturnType<typeof currentIssues>['errors'], isEmpty: () => boolean) {
  return {
    validator: async () => {
      if (isEmpty()) return Promise.resolve()
      const text = fieldErrors.value[field] ?? currentIssues().errors[field] ?? ''
      return text ? Promise.reject(text) : Promise.resolve()
    },
    trigger: ['blur', 'change'] as string[],
  }
}

const rules = computed(() => ({
  businessType: [{ required: true, message: '请选择关联的出差类型', trigger: 'change' as const }],
  startValue: [
    { required: true, message: '请选择出差开始时间', trigger: 'change' as const },
    validatorFor('startTime', () => !draft.startValue),
  ],
  endValue: [
    { required: true, message: '请选择出差结束时间', trigger: 'change' as const },
    validatorFor('endTime', () => !draft.endValue),
  ],
  requestedAmount: [
    validatorFor('requestedAmount', () => draft.requestedAmount === null || draft.requestedAmount === ''),
  ],
  purpose: [
    { required: true, message: '请填写报销说明', trigger: 'blur' as const },
    validatorFor('purpose', () => !draft.purpose.trim()),
  ],
}))

/* ------------------------------- 保存 ------------------------------- */

function snapshot(): string {
  return JSON.stringify([
    draft.businessType,
    startWall.value,
    endWall.value,
    draft.requestedAmount ?? null,
    draft.purpose,
  ])
}

async function onSave() {
  formAlert.value = null

  const issues = currentIssues()
  fieldErrors.value = { ...fieldErrors.value, ...issues.errors }

  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  if (!issues.ok) {
    formAlert.value = { scope: 'field', title: '填写内容有误', detail: '请按提示修正标红的字段后重新保存。' }
    return
  }

  const current = snapshot()
  if (current !== saveSnapshot) {
    saveRequestId = buildRequestId()
    saveSnapshot = current
  }

  const payload: ExpenseDraftRequest = {
    businessType: draft.businessType as ExpenseDraftRequest['businessType'],
    startTime: wallClockToWire(startWall.value),
    endTime: wallClockToWire(endWall.value),
    purpose: draft.purpose.trim(),
    requestId: saveRequestId,
  }
  if (draft.requestedAmount !== null && String(draft.requestedAmount) !== '') {
    payload.requestedAmount = Number(draft.requestedAmount)
  }

  submitting.value = true
  try {
    const result = await createExpenseDraft(payload)
    savedId.value = result.id
    approvalRequestId = buildRequestId()
    message.success('已保存')
    await loadAttachments(result.id)
  } catch (error) {
    const info = classifyTravelError(error)
    if (info.fieldErrors) fieldErrors.value = { ...fieldErrors.value, ...info.fieldErrors }
    formAlert.value = info
  } finally {
    submitting.value = false
  }
}

/* ------------------------------- 提交审批 ------------------------------- */

async function onSubmitApproval() {
  formAlert.value = null
  savingApproval.value = true
  try {
    receipt.value = await submitTravelExpense({ draftId: savedId.value, requestId: approvalRequestId })
    message.success('已提交审批')
  } catch (error) {
    const status = (error as { status?: number } | null)?.status
    if (status === 404) {
      // 后端审批端点尚未部署：如实说明，不谎报已提交
      formAlert.value = {
        scope: 'unavailable',
        title: '审批接口尚未接通',
        detail: '报销单已保存，但后端还没有提供报销审批端点，本次未提交审批。',
      }
    } else {
      formAlert.value = classifyTravelError(error)
    }
  } finally {
    savingApproval.value = false
  }
}

function restart() {
  receipt.value = null
  savedId.value = ''
  approvalRequestId = ''
  saveSnapshot = ''
  fieldErrors.value = {}
  formAlert.value = null
  attachments.value = []
  attachmentsError.value = ''
  formRef.value?.resetFields()
  Object.assign(draft, { businessType: '', startValue: '', endValue: '', requestedAmount: null, purpose: '' })
}

/* ------------------------------- 凭证附件 ------------------------------- */

const attachments = ref<ExpenseAttachment[]>([])
const attachmentsLoading = ref(false)
const attachmentsError = ref('')
const uploading = ref(false)
const downloadingId = ref('')

async function loadAttachments(draftId: string) {
  attachmentsLoading.value = true
  attachmentsError.value = ''
  try {
    attachments.value = await getExpenseAttachments(draftId)
  } catch (error) {
    attachments.value = []
    const info = classifyTravelError(error)
    attachmentsError.value = `${info.title}：${info.detail}`
  } finally {
    attachmentsLoading.value = false
  }
}

async function onPickFile(file: File) {
  const issue = validateAttachmentLocal(file)
  if (issue) {
    message.error(issue)
    return false
  }
  if (attachments.value.length >= ATTACHMENT_MAX_COUNT) {
    message.error(`每笔最多上传 ${ATTACHMENT_MAX_COUNT} 个附件`)
    return false
  }
  uploading.value = true
  try {
    await uploadExpenseAttachment(savedId.value, file)
    message.success('凭证已上传')
    await loadAttachments(savedId.value)
  } catch (error) {
    // 扩展名与内容是否一致只有后端能判，这里如实回显服务端原因
    const info = classifyTravelError(error)
    message.error(`${info.title}：${info.detail}`)
  } finally {
    uploading.value = false
  }
  return false
}

async function onDownload(item: ExpenseAttachment) {
  downloadingId.value = item.id
  try {
    const blob = await downloadExpenseAttachment(item.id)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = item.name
    link.click()
    URL.revokeObjectURL(url)
  } catch (error) {
    const info = classifyTravelError(error)
    message.error(`${info.title}：${info.detail}`)
  } finally {
    downloadingId.value = ''
  }
}
</script>

<template>
  <section class="oa-expense">
    <OaPageHero title="差旅报销" subtitle="填写报销信息、上传凭证并提交审批，由部门负责人审批" />

    <a-alert
      class="oa-expense__notice"
      type="info"
      show-icon
      message="先保存报销单，再上传凭证，最后提交审批"
      description="凭证附件需要挂在已保存的报销单上，所以附件字段在保存之后才可上传；保存后表单内容锁定，如需修改请重新填写。报销由部门负责人单级审批；请假与出差会按时长追加二级审批。"
    />

    <!-- 提交成功 -->
    <a-card v-if="receipt" class="oa-expense__card" :bordered="false">
      <a-result
        status="success"
        title="差旅报销已提交审批"
        sub-title="已进入审批流程（由部门负责人审批），可在「审批中心 · 我的申请」查看进度。"
      >
        <template #extra>
          <a-descriptions bordered :column="1" size="small" class="oa-expense__receipt">
            <a-descriptions-item label="申请编号">{{ receipt.applicationId }}</a-descriptions-item>
            <a-descriptions-item label="提交时间">{{ receipt.submittedAt }}</a-descriptions-item>
          </a-descriptions>
          <a-space>
            <a-button type="primary" @click="restart">再报一笔</a-button>
            <a-button @click="router.push('/approvals/mine')">查看我的申请</a-button>
          </a-space>
        </template>
      </a-result>
    </a-card>

    <!-- 表单 -->
    <a-card v-else class="oa-expense__card" :bordered="false">
      <a-alert
        v-if="formAlert"
        class="oa-expense__alert"
        :type="formAlert.scope === 'unavailable' ? 'warning' : 'error'"
        show-icon
        :message="formAlert.title"
        :description="formAlert.detail"
      />

      <a-form ref="formRef" :model="draft" :rules="rules" layout="vertical" @finish="onSave">
        <a-form-item
          label="关联出差类型"
          name="businessType"
          required
          :help="fieldErrors.businessType"
          :validate-status="fieldErrors.businessType ? 'error' : undefined"
        >
          <a-radio-group
            v-model:value="draft.businessType"
            button-style="solid"
            :disabled="formLocked"
            @change="clearFieldError('businessType')"
          >
            <a-radio-button v-for="option in TRIP_TYPE_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </a-radio-button>
          </a-radio-group>
        </a-form-item>

        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item
              label="出差开始时间"
              name="startValue"
              required
              :help="fieldErrors.startTime"
              :validate-status="fieldErrors.startTime ? 'error' : undefined"
            >
              <a-date-picker
                v-model:value="draft.startValue"
                class="oa-expense__picker"
                :show-time="{ format: 'HH:mm', minuteStep: 60 }"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DD HH:mm:ss"
                :disabled-time="disabledTime"
                :disabled="formLocked"
                placeholder="选择开始时间（整点）"
                @change="onPickerChange('startValue', $event)"
              />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item
              label="出差结束时间"
              name="endValue"
              required
              :help="fieldErrors.endTime"
              :validate-status="fieldErrors.endTime ? 'error' : undefined"
            >
              <a-date-picker
                v-model:value="draft.endValue"
                class="oa-expense__picker"
                :show-time="{ format: 'HH:mm', minuteStep: 60 }"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DD HH:mm:ss"
                :disabled-time="disabledTime"
                :disabled="formLocked"
                placeholder="选择结束时间（整点）"
                @change="onPickerChange('endValue', $event)"
              />
            </a-form-item>
          </a-col>
        </a-row>

        <a-form-item label="出差时长">
          <div class="oa-expense__duration">
            <strong>{{ formatTripDuration(durationHours) }}</strong>
            <span class="oa-expense__hint">按起止时间之间的自然小时计算；报销可对应已发生的行程。</span>
          </div>
        </a-form-item>

        <a-form-item
          label="报销金额"
          name="requestedAmount"
          :help="fieldErrors.requestedAmount"
          :validate-status="fieldErrors.requestedAmount ? 'error' : undefined"
        >
          <a-input-number
            v-model:value="draft.requestedAmount"
            :min="0"
            :precision="2"
            :disabled="formLocked"
            placeholder="选填，最多 2 位小数"
            class="oa-expense__amount"
            @change="clearFieldError('requestedAmount')"
          />
          <span class="oa-expense__hint">单位：元。最终金额以财务核定为准。</span>
        </a-form-item>

        <a-form-item
          label="报销说明"
          name="purpose"
          required
          :help="fieldErrors.purpose"
          :validate-status="fieldErrors.purpose ? 'error' : undefined"
        >
          <a-textarea
            v-model:value="draft.purpose"
            :rows="4"
            :disabled="formLocked"
            placeholder="请说明本次报销对应的行程与费用构成"
            @change="clearFieldError('purpose')"
          />
          <div class="oa-expense__counter">
            {{ purposeBytes }} 字节
            <span class="oa-expense__hint">（按 UTF-8 字节计，上限 65535）</span>
          </div>
        </a-form-item>

        <!-- 凭证附件：本表单的一个字段，不是独立板块 -->
        <a-form-item label="凭证附件">
          <template v-if="!savedId">
            <div class="oa-expense__locked">
              保存报销单后即可上传凭证（PDF / PNG / JPG，单个 ≤10MB，最多 {{ ATTACHMENT_MAX_COUNT }} 个）
            </div>
          </template>
          <template v-else>
            <a-space class="oa-expense__attach-bar">
              <a-upload
                :show-upload-list="false"
                :before-upload="onPickFile"
                accept=".pdf,.png,.jpg,.jpeg"
              >
                <a-button :loading="uploading">上传凭证</a-button>
              </a-upload>
              <span class="oa-expense__hint">
                仅 PDF / PNG / JPG，单个 ≤10MB，最多 {{ ATTACHMENT_MAX_COUNT }} 个
              </span>
            </a-space>

            <a-alert v-if="attachmentsError" type="error" show-icon :message="attachmentsError" />
            <a-spin v-else :spinning="attachmentsLoading">
              <a-list v-if="attachments.length" size="small" :data-source="attachments" class="oa-expense__attach-list">
                <template #renderItem="{ item }">
                  <a-list-item>
                    <a-list-item-meta :title="item.name" :description="formatBytes(item.byteSize)" />
                    <template #actions>
                      <a-button type="link" size="small" :loading="downloadingId === item.id" @click="onDownload(item)">
                        下载
                      </a-button>
                    </template>
                  </a-list-item>
                </template>
              </a-list>
              <a-empty v-else description="尚未上传凭证" />
            </a-spin>
          </template>
        </a-form-item>

        <a-form-item>
          <a-space>
            <a-button v-if="!savedId" type="primary" html-type="submit" :loading="submitting">保存</a-button>
            <template v-else>
              <a-button type="primary" :loading="savingApproval" @click="onSubmitApproval">提交审批</a-button>
              <a-button :disabled="savingApproval" @click="restart">重新填写</a-button>
            </template>
            <a-button :disabled="submitting || savingApproval" @click="router.push('/apply')">返回</a-button>
          </a-space>
          <div v-if="submitting" class="oa-expense__hint">正在保存，请勿重复点击。</div>
          <div v-else-if="savedId" class="oa-expense__hint">
            报销单号 {{ savedId }} 已保存；确认凭证无误后提交审批。
          </div>
        </a-form-item>
      </a-form>
    </a-card>
  </section>
</template>

<style scoped>
.oa-expense {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
.oa-expense__notice,
.oa-expense__alert {
  margin-bottom: var(--oa-space-sm);
}
.oa-expense__card {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}
.oa-expense__picker,
.oa-expense__amount {
  width: 100%;
}
.oa-expense__duration {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-expense__hint {
  color: var(--oa-text-tertiary);
  font-size: var(--oa-font-small);
}
.oa-expense__counter {
  margin-top: 4px;
  text-align: right;
  font-size: var(--oa-font-small);
  color: var(--oa-text-secondary);
}
.oa-expense__locked {
  padding: var(--oa-space-sm) var(--oa-space);
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
  background: var(--oa-bg-muted);
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius);
}
.oa-expense__attach-bar {
  margin-bottom: var(--oa-space-xs);
}
.oa-expense__attach-list {
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius);
}
.oa-expense__receipt {
  margin-bottom: var(--oa-space);
}
</style>
