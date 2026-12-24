<script setup lang="ts">
/**
 * 差旅报销（`/apply/travel-expense`）。
 *
 * 排版与「请假申请」(`LeaveApplyView.vue`) 对齐：单卡片表单 →
 * 两列起止时间 → 只读回显 → 说明 + 字节计数 → 底部主/次按钮。**不修改请假页面。**
 *
 * 校验展示口径与请假页一致：**红字只在字段被交互过、或点过提交之后出现**，
 * `:help` / `:validate-status` 只绑定显式累积的 `fieldErrors`，进页面不飘红。
 *
 * 表单与所选凭证通过同一次请求提交。
 *
 * 审批规则：按 2026-11 审批路径规则由后端解析（差旅报销：直属负责人 → 财务复核），
 * 一级同意后单据仍是 PENDING，财务复核同意才 APPROVED；前端不参与解析、也不假设层级数，
 * 页面只说「审批人由服务端解析」，进度看审批中心；
 * 若后端审批端点尚未部署，页面如实提示「审批接口尚未接通」，绝不假装已提交。
 */
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { FormInstance } from 'ant-design-vue'
import { message } from 'ant-design-vue'
import { submitTravelExpenseForm } from '../../api/travel'
import type { ExpenseDraftRequest, ExpenseReceipt } from '../../types/travel'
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

/**
 * 是否已经点过「提交申请」。
 *
 * 字段级红字只在**提交之后**出现：只填了一部分时，其它字段的校验失败不是用户此刻要处理的信息，
 * 提前标红会让人以为表单坏了。提交过一次之后行为不变（错误随输入实时清除、再次提交重新校验）。
 */
const submitAttempted = ref(false)

const submitting = ref(false)
const formAlert = ref<TravelErrorInfo | null>(null)

const receipt = ref<ExpenseReceipt | null>(null)
const attachments = ref<File[]>([])
let requestId = buildRequestId()
let lastSnapshot = ''
let attachmentRevision = 0

const startWall = computed(() => normalizeWall(draft.startValue))
const endWall = computed(() => normalizeWall(draft.endValue))
const durationHours = computed(() =>
  startWall.value && endWall.value ? durationHoursBetween(startWall.value, endWall.value) : 0,
)
const purposeBytes = computed(() => utf8ByteLength(draft.purpose))

const formLocked = submitting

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
      // 点提交之前不产生任何字段级红字（含本地实时校验兜底）
      if (!submitAttempted.value) return Promise.resolve()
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

async function onSubmit() {
  if (submitting.value) return
  // 从这里开始才允许出现字段级红字
  submitAttempted.value = true
  formAlert.value = null
  const issues = currentIssues()
  fieldErrors.value = { ...issues.errors }
  if (!issues.ok) {
    formAlert.value = { scope: 'field', title: '填写内容有误', detail: '请修正标红字段后重新提交。' }
    return
  }
  const payload: ExpenseDraftRequest = {
    businessType: draft.businessType as ExpenseDraftRequest['businessType'],
    startTime: wallClockToWire(startWall.value),
    endTime: wallClockToWire(endWall.value),
    purpose: draft.purpose.trim(),
    requestId,
  }
  if (draft.requestedAmount !== null && String(draft.requestedAmount) !== '') {
    payload.requestedAmount = Number(draft.requestedAmount)
  }
  const snapshot = JSON.stringify({ ...payload, requestId: undefined, attachmentRevision })
  if (snapshot !== lastSnapshot) {
    requestId = buildRequestId()
    lastSnapshot = snapshot
  }
  payload.requestId = requestId
  submitting.value = true
  try {
    receipt.value = await submitTravelExpenseForm(payload, attachments.value)
    message.success('已提交审批')
  } catch (error) {
    const info = classifyTravelError(error)
    if (info.fieldErrors) fieldErrors.value = { ...fieldErrors.value, ...info.fieldErrors }
    formAlert.value = info.scope === 'network'
      ? { ...info, detail: '提交结果尚未确认，请保持表单和凭证不变后重试，或到我的申请核对。' }
      : info
  } finally {
    submitting.value = false
  }
}

function restart() {
  receipt.value = null
  lastSnapshot = ''
  // 新表单回到「没点过提交」的干净状态：否则业务规则校验器不再早退，用户刚填一项就可能飘红
  submitAttempted.value = false
  fieldErrors.value = {}
  formAlert.value = null
  attachments.value = []
  formRef.value?.resetFields()
  Object.assign(draft, { businessType: '', startValue: '', endValue: '', requestedAmount: null, purpose: '' })
}

function onPickFile(file: File) {
  if (submitting.value) return false
  const issue = validateAttachmentLocal(file)
  if (issue) message.error(issue)
  else if (attachments.value.length >= ATTACHMENT_MAX_COUNT) message.error(`每笔最多上传 ${ATTACHMENT_MAX_COUNT} 个附件`)
  else {
    attachments.value.push(file)
    attachmentRevision++
  }
  return false
}

function removeFile(index: number) {
  attachments.value.splice(index, 1)
  attachmentRevision++
}
</script>

<template>
  <section class="oa-expense">

    <!-- 提交成功 -->
    <a-card v-if="receipt" class="oa-expense__card" :bordered="false">
      <a-result
        status="success"
        title="差旅报销已提交审批"
        :sub-title="`申请编号：${receipt.applicationId}`"
      >
        <template #extra>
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

      <a-form ref="formRef" :model="draft" :rules="rules" layout="vertical" @finish="onSubmit">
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
          <a-space class="oa-expense__attach-bar">
            <a-upload :show-upload-list="false" :before-upload="onPickFile"
              :disabled="submitting" multiple accept=".pdf,.png,.jpg,.jpeg">
              <a-button html-type="button" :disabled="submitting">选择凭证</a-button>
            </a-upload>
            <span class="oa-expense__hint">选填，PDF / PNG / JPG，单个 ≤10 MiB，最多 {{ ATTACHMENT_MAX_COUNT }} 个</span>
          </a-space>
          <a-list v-if="attachments.length" size="small" :data-source="attachments" class="oa-expense__attach-list">
            <template #renderItem="{ item, index }">
              <a-list-item>
                <a-list-item-meta :title="item.name" :description="formatBytes(item.size)" />
                <template #actions>
                  <a-button type="link" html-type="button" size="small" :disabled="submitting" @click="removeFile(index)">移除</a-button>
                </template>
              </a-list-item>
            </template>
          </a-list>
        </a-form-item>

        <a-form-item>
          <a-space>
            <a-button type="primary" html-type="submit" :loading="submitting" :disabled="submitting">提交审批</a-button>
            <a-button html-type="button" :disabled="submitting" @click="router.push('/apply')">返回</a-button>
          </a-space>
          <div v-if="submitting" class="oa-expense__hint" role="status">正在提交，请勿重复点击。</div>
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
/* 表单错误/冲突提示条（顶部那条「先保存再上传」说明已按用户要求移除） */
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
</style>
