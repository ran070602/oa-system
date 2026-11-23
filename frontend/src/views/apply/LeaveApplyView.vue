<script setup lang="ts">
/**
 * 请假申请表单（`/apply/leave`）。
 *
 * 本批范围：表单 + 校验 + 预计审批路径 + 提交。**不含**详情、办理、撤回、已办。
 *
 * 关键约定：
 * - 时间一律按 **Asia/Shanghai** 处理，不使用浏览器本地时区（见 `utils/leave.ts` 顶部说明）；
 * - 时长与审批层级以服务端为准，页面上的时长只是即时回显，并明确标注「以服务端为准」；
 * - 预计审批路径必须标注「预计」，且不能当作提交成功的保证（契约第 55、96 行）；
 * - 幂等键：同一份表单内容重试沿用同一个 `requestId`；表单内容变了才换新键。
 *   网络中断 / 5xx 属于「结果未知」，**绝不提示提交成功**，也不能换键重试（否则会变成第二笔申请）；
 * - 后端接口目前尚未实现（已用已认证请求探测，全部 404）。页面不伪造任何数据，
 *   接口 404 时展示明确的「接口尚未接通」标识。
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import type { FormInstance } from 'ant-design-vue'
import { previewLeave, submitLeave } from '../../api/leave'
import type { LeavePreviewResult, LeaveSubmitReceipt, LeaveType } from '../../types/leave'
import {
  LEAVE_TYPE_OPTIONS,
  REASON_MAX_LENGTH,
  beijingNowWallClock,
  buildRequestId,
  classifyLeaveError,
  countCodePoints,
  durationHoursBetween,
  formatDuration,
  leaveTypeLabel,
  pickerValueToWall,
  toWholeHourPickerValue,
  validateLeaveDraft,
  wallClockToWire,
} from '../../utils/leave'
import type { LeaveErrorInfo, LeaveFieldError } from '../../utils/leave'

defineOptions({ name: 'LeaveApplyView' })

const router = useRouter()

/* ------------------------------ 表单状态 ------------------------------ */

const formRef = ref<FormInstance>()
const draft = reactive({
  leaveType: null as LeaveType | null,
  startValue: '' as string,
  endValue: '' as string,
  reason: '',
})

const submitting = ref(false)
const submitReceipt = ref<LeaveSubmitReceipt | null>(null)
const formAlert = ref<LeaveErrorInfo | null>(null)

/** 后端尚未提供接口时的显式标识（由真实 404 驱动，接口上线后自动消失） */
const apiUnavailable = ref(false)

const beijingToday = ref(beijingNowWallClock().slice(0, 10))
const reasonLength = computed(() => countCodePoints(draft.reason.trim()))

const startWall = computed(() => pickerValueToWall(draft.startValue))
const endWall = computed(() => pickerValueToWall(draft.endValue))

/** 即时回显的时长；落库以服务端 `durationHours` 为准 */
const localDurationHours = computed(() => {
  if (!startWall.value || !endWall.value) return 0
  if (endWall.value <= startWall.value) return 0
  return durationHoursBetween(startWall.value, endWall.value)
})

/* ------------------------------ 校验规则 ------------------------------ */

/** 只禁掉今天之前的日期：返回 true 表示禁用（用字符串比较，不经浏览器时区） */
function disabledDate(current: { format: (token: string) => string }): boolean {
  if (!current) return false
  return current.format('YYYY-MM-DD') < beijingToday.value
}

function fieldError(field: LeaveFieldError): string {
  const result = validateLeaveDraft({
    leaveType: draft.leaveType,
    startWall: startWall.value,
    endWall: endWall.value,
    reason: draft.reason,
  })
  return result.errors[field] ?? ''
}

/**
 * 自定义校验器。
 *
 * `isEmpty` 为真时直接放行 —— 空值交给同一条 `a-form-item` 上的 `required` 规则；
 * 两边都报同一句话会让错误提示渲染两遍（也会让测试的 strict 模式匹配到两个元素）。
 */
/**
 * 时间粒度是一小时：把分钟、秒里所有非 0 的选项都禁掉。
 * 只靠 `minuteStep` 不够 —— 它只影响可选步长，面板仍可能带着"当前分钟"作为初值。
 *
 * 并且**今天已过去的整点也直接禁掉**（与出差/加班页同一套口径）：请假不允许补提过去时间，
 * 以前只有在提交时才被本地校验拦下，现在面板里就点不出来。
 *
 * 注意 `current === null` 的情况：面板刚打开、还没选过任何日期时，vc-picker 传的就是 null，
 * 此时按「今天」处理 —— 否则第一次打开面板时「今天已过去的整点」根本禁不掉，
 * 用户仍然可以点中并确定一个过去的时间。
 */
function disabledTime(current: { format: (token: string) => string } | null) {
  const nonZero = () => Array.from({ length: 60 }, (_, i) => i).filter((v) => v !== 0)
  const wholeHourOnly = { disabledMinutes: nonZero, disabledSeconds: nonZero }
  const day = current ? current.format('YYYY-MM-DD') : beijingToday.value
  if (day !== beijingToday.value) return wholeHourOnly
  const nowHour = Number(beijingNowWallClock().slice(11, 13))
  const hours = Array.from({ length: 24 }, (_, i) => i)
  return { ...wholeHourOnly, disabledHours: () => hours.filter((hour) => hour < nowHour) }
}

/** 控件值一律收敛到整点，保证「输入框显示的」就是「参与校验与提交的」 */
function onPickerChange(field: 'start' | 'end', value: string) {
  const whole = toWholeHourPickerValue(value)
  if (field === 'start') {
    draft.startValue = whole
    clearFieldError('startTime')
  } else {
    draft.endValue = whole
    clearFieldError('endTime')
  }
}

function validatorFor(field: LeaveFieldError, isEmpty: () => boolean) {
  return {
    validator: async () => {
      if (isEmpty()) return Promise.resolve()
      const text = fieldError(field)
      if (text) return Promise.reject(text)
      return Promise.resolve()
    },
    trigger: 'change' as const,
  }
}

/**
 * 服务端返回的字段级错误。
 *
 * 注意：`ant-design-vue@4.2.6` 的 `FormInstance` **没有 `setFields`**
 * （只有 `resetFields` / `clearValidate` / `validateFields` / `getFieldsValue` / `validate` /
 * `scrollToField`，与 React antd v5 不同）。所以服务端的字段错误不能用 `setFields` 注入，
 * 改成用 `a-form-item` 的 `:help` 单独展示，并在该字段变化时清空。
 */
const fieldErrors = ref<Partial<Record<LeaveFieldError, string>>>({})

function showServerFieldError(field: LeaveFieldError, text: string) {
  fieldErrors.value = { ...fieldErrors.value, [field]: text }
}

function clearFieldError(field: LeaveFieldError) {
  if (!fieldErrors.value[field]) return
  const next = { ...fieldErrors.value }
  delete next[field]
  fieldErrors.value = next
}

const rules = {
  leaveType: [{ required: true, message: '请选择请假类型', trigger: 'change' as const }],
  startValue: [
    { required: true, message: '请选择开始时间', trigger: 'change' as const },
    validatorFor('startTime', () => !draft.startValue),
  ],
  endValue: [
    { required: true, message: '请选择结束时间', trigger: 'change' as const },
    validatorFor('endTime', () => !draft.endValue),
  ],
  reason: [
    { required: true, message: '请填写请假事由', trigger: 'blur' as const },
    validatorFor('reason', () => draft.reason.trim().length === 0),
  ],
}

/* --------------------------- 预计审批路径 ---------------------------- */

type PreviewState = 'idle' | 'loading' | 'ok' | 'error'
const previewState = ref<PreviewState>('idle')
const previewResult = ref<LeavePreviewResult | null>(null)
const previewError = ref<LeaveErrorInfo | null>(null)
/** 预览不可作为提交保证，必须显式标注 */
const PREVIEW_LABEL = '预计'

let previewTimer: ReturnType<typeof setTimeout> | null = null

const previewReady = computed(
  () => Boolean(draft.leaveType) && Boolean(startWall.value) && Boolean(endWall.value) && endWall.value > startWall.value,
)

async function loadPreview() {
  const leaveType = draft.leaveType
  if (!leaveType || !startWall.value || !endWall.value || endWall.value <= startWall.value) {
    previewState.value = 'idle'
    previewResult.value = null
    previewError.value = null
    return
  }
  previewState.value = 'loading'
  previewError.value = null
  try {
    const result = await previewLeave({
      leaveType,
      startTime: wallClockToWire(startWall.value),
      endTime: wallClockToWire(endWall.value),
    })
    previewResult.value = result
    previewState.value = 'ok'
  } catch (error) {
    const info = classifyLeaveError(error)
    if (info.scope === 'unavailable') apiUnavailable.value = true
    // 预览也会因为时间非法被拒：把服务端的字段级原因标到对应输入框上，
    // 让用户直接看到「为什么这个时间不行」，而不是只在预览区看一句话
    if (info.fieldErrors) {
      fieldErrors.value = { ...fieldErrors.value, ...info.fieldErrors }
    }
    previewError.value = info
    previewResult.value = null
    previewState.value = 'error'
  }
}

function schedulePreview() {
  if (previewTimer) clearTimeout(previewTimer)
  previewTimer = setTimeout(() => {
    void loadPreview()
  }, 350)
}

watch([() => draft.leaveType, startWall, endWall], () => {
  if (submitReceipt.value) return
  schedulePreview()
})

onBeforeUnmount(() => {
  if (previewTimer) clearTimeout(previewTimer)
})

/* ---------------------------- 幂等键与提交 ---------------------------- */

/**
 * 同一份内容重试时必须沿用同一个 `requestId`（契约第 67、71 行）。
 * 做法：把参与提交的内容做快照，快照不变就复用旧键；快照变了才生成新键。
 */
let requestId = ''
let requestSnapshot = ''

function snapshotOf(leaveType: string, startTime: string, endTime: string, reason: string): string {
  return JSON.stringify([leaveType, startTime, endTime, reason])
}

function ensureRequestId(leaveType: string, startTime: string, endTime: string, reason: string): string {
  const snapshot = snapshotOf(leaveType, startTime, endTime, reason)
  if (!requestId || snapshot !== requestSnapshot) {
    requestId = buildRequestId()
    requestSnapshot = snapshot
  }
  return requestId
}

/** 结果未知时给用户的、可执行的动作 */
async function goToMyApplications() {
  await router.push('/approvals/mine')
}

async function onSubmit() {
  if (submitting.value || submitReceipt.value) return
  formAlert.value = null

  try {
    await formRef.value?.validate()
  } catch {
    // antd 已把字段级错误渲染在对应表单项下，这里只把首个错误滚动进视野
    return
  }

  const leaveType = draft.leaveType
  if (!leaveType) return

  const validated = validateLeaveDraft({
    leaveType,
    startWall: startWall.value,
    endWall: endWall.value,
    reason: draft.reason,
  })
  if (!validated.ok) return

  const reason = draft.reason.trim()
  const startTime = wallClockToWire(startWall.value)
  const endTime = wallClockToWire(endWall.value)
  const id = ensureRequestId(leaveType, startTime, endTime, reason)

  submitting.value = true
  try {
    const receipt = await submitLeave({
      leaveType,
      startTime,
      endTime,
      reason,
      requestId: id,
    })
    submitReceipt.value = receipt
    // 文案与结果面板标题区分开，避免两条一模一样的提示
    message.success('申请已提交')
  } catch (error) {
    const info = classifyLeaveError(error)
    if (info.scope === 'unavailable') apiUnavailable.value = true
    // 服务端按字段给出提示时逐项标红（实现文档：400 INVALID_ARGUMENT 的 data.fieldErrors）
    if (info.fieldErrors) {
      fieldErrors.value = { ...fieldErrors.value, ...info.fieldErrors }
    }
    if (info.scope === 'field' && info.field) {
      showServerFieldError(info.field, info.detail)
    }
    // 结果未知时保留幂等键；明确的校验失败则换新键，避免“改了内容还用旧键”被判 409
    if (!info.keepRequestId) {
      requestId = ''
      requestSnapshot = ''
    }
    formAlert.value = info
  } finally {
    submitting.value = false
  }
}

function fillAnother() {
  submitReceipt.value = null
  formAlert.value = null
  draft.leaveType = null
  draft.startValue = ''
  draft.endValue = ''
  draft.reason = ''
  previewState.value = 'idle'
  previewResult.value = null
  previewError.value = null
  requestId = ''
  requestSnapshot = ''
  formRef.value?.clearValidate()
}
</script>

<template>
  <div class="oa-leave">

    <!-- 接口未接通：由真实 404 驱动，接口上线后自动消失 -->
    <a-alert
      v-if="apiUnavailable"
      class="oa-leave__notice"
      type="warning"
      show-icon
      message="请假接口尚未接通"
      description="后端还没有提供请假的提交、预览与查询接口，本页暂时无法真正提交。页面不会用演示数据代替真实结果。"
    />

    <!-- 提交成功 -->
    <a-card v-if="submitReceipt" class="oa-leave__card" :bordered="false">
      <a-result
        status="success"
        title="请假申请已提交"
        :sub-title="`申请编号：${submitReceipt.applicationId}`"
      >
        <template #extra>
          <a-button type="primary" @click="goToMyApplications">查看我的申请</a-button>
          <a-button @click="fillAnother">再填一笔</a-button>
        </template>
      </a-result>
    </a-card>

    <!-- 表单 -->
    <a-card v-else class="oa-leave__card" :bordered="false">
      <a-alert
        v-if="formAlert"
        class="oa-leave__alert"
        :type="formAlert.scope === 'permission' ? 'error' : formAlert.scope === 'unknown-result' ? 'warning' : 'error'"
        show-icon
        :message="formAlert.title"
        :description="formAlert.detail"
      />

      <a-form
        ref="formRef"
        :model="draft"
        :rules="rules"
        layout="vertical"
        @finish="onSubmit"
      >
        <a-form-item label="请假类型" name="leaveType" required>
          <a-radio-group v-model:value="draft.leaveType" button-style="solid">
            <a-radio-button v-for="item in LEAVE_TYPE_OPTIONS" :key="item.value" :value="item.value">
              {{ item.label }}
            </a-radio-button>
          </a-radio-group>
        </a-form-item>

        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item
              label="开始时间"
              name="startValue"
              required
              :help="fieldErrors.startTime"
              :validate-status="fieldErrors.startTime ? 'error' : undefined"
            >
              <a-date-picker
                v-model:value="draft.startValue"
                class="oa-leave__picker"
                :show-time="{ format: 'HH:mm', minuteStep: 60 }"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DD HH:mm:ss"
                :disabled-date="disabledDate"
                :disabled-time="disabledTime"
                placeholder="选择开始时间（整点）"
                @change="onPickerChange('start', $event)"
              />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item
              label="结束时间"
              name="endValue"
              required
              :help="fieldErrors.endTime"
              :validate-status="fieldErrors.endTime ? 'error' : undefined"
            >
              <a-date-picker
                v-model:value="draft.endValue"
                class="oa-leave__picker"
                :show-time="{ format: 'HH:mm', minuteStep: 60 }"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DD HH:mm:ss"
                :disabled-date="disabledDate"
                :disabled-time="disabledTime"
                placeholder="选择结束时间（整点）"
                @change="onPickerChange('end', $event)"
              />
            </a-form-item>
          </a-col>
        </a-row>

        <a-form-item label="请假时长">
          <div class="oa-leave__duration">
            <strong>{{ formatDuration(localDurationHours) }}</strong>
            <span class="oa-leave__hint">按开始与结束之间的自然小时计算；最终以服务端返回的时长为准。</span>
          </div>
        </a-form-item>

        <a-form-item
          label="请假事由"
          name="reason"
          required
          :help="fieldErrors.reason"
          :validate-status="fieldErrors.reason ? 'error' : undefined"
        >
          <a-textarea
            v-model:value="draft.reason"
            :rows="4"
            placeholder="请说明请假原因"
            @change="clearFieldError('reason')"
          />
          <div class="oa-leave__counter" :class="{ 'oa-leave__counter--over': reasonLength > REASON_MAX_LENGTH }">
            {{ reasonLength }} / {{ REASON_MAX_LENGTH }}
            <span class="oa-leave__hint">（按 Unicode 字符计数）</span>
          </div>
        </a-form-item>

        <!-- 预计审批路径 -->
        <a-form-item label="预计审批路径">
          <div class="oa-leave__preview">
            <div class="oa-leave__preview-head">
              <a-tag color="warning">{{ PREVIEW_LABEL }}</a-tag>
              <span class="oa-leave__hint">
                按当前组织与申请信息由服务端实时解析，<strong>不是提交结果</strong>；实际审批人与节点以提交后的服务端分配为准。
              </span>
            </div>

            <a-spin v-if="previewState === 'loading'" size="small" />

            <template v-else-if="previewState === 'ok' && previewResult">
              <ol v-if="previewResult.estimatedNodes?.length" class="oa-leave__nodes">
                <li v-for="(node, index) in previewResult.estimatedNodes ?? []" :key="index">
                  <span class="oa-leave__node-name">{{ node.nodeName }}</span>
                  <span v-if="node.assigneeName" class="oa-leave__node-assignee">{{ node.assigneeName }}</span>
                </li>
              </ol>
              <span v-else class="oa-leave__hint">服务端未返回预计节点。</span>
            </template>

            <span v-else-if="previewState === 'error'" class="oa-leave__preview-error">
              {{ previewError?.title }}：{{ previewError?.detail }}
            </span>

            <span v-else class="oa-leave__hint">选择请假类型与起止时间后自动获取。</span>
          </div>
        </a-form-item>

        <a-form-item>
          <a-space>
            <a-button type="primary" html-type="submit" :loading="submitting" :disabled="submitting">
              {{ submitting ? '提交中…' : '提交申请' }}
            </a-button>
            <a-button @click="router.push('/apply')">返回</a-button>
          </a-space>
          <div v-if="submitting" class="oa-leave__hint">正在提交，请勿重复点击。</div>
        </a-form-item>
      </a-form>
    </a-card>
  </div>
</template>

<style scoped>
.oa-leave {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
.oa-leave__notice,
.oa-leave__alert {
  margin-bottom: 0;
}
.oa-leave__card {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}
.oa-leave__picker {
  width: 100%;
}
.oa-leave__duration {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.oa-leave__hint {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-leave__counter {
  margin-top: 4px;
  text-align: right;
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-leave__counter--over {
  color: var(--oa-semantic-error);
}
.oa-leave__preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 12px;
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius);
}
.oa-leave__preview-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-leave__nodes {
  margin: 0;
  padding-left: 20px;
  color: var(--oa-text);
}
.oa-leave__nodes li {
  line-height: 1.8;
}
.oa-leave__node-name {
  margin-right: 8px;
}
.oa-leave__node-assignee {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-leave__preview-error {
  color: var(--oa-semantic-error);
  font-size: var(--oa-font-small);
}
</style>
