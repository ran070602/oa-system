<script setup lang="ts">
/**
 * 离职申请表单（`/apply/resignation`）。
 *
 * 本批范围：表单 + 本地校验 + 提交回执。
 * **不含**详情、办理、撤回、我的申请列表（那些是后续独立任务）。
 * 「预计审批路径」板块已按要求移除，页面不再调用 `preview` 接口。
 *
 * 排版与「请假申请」(`LeaveApplyView.vue`) 对齐：单卡片表单 → 字段 → 底部主/次按钮。
 *
 * 关键约定：
 * - 期望离职日期是**无时区日期**（`yyyy-MM-dd`），用 `value-format` 直接与后端字段对接，
 *   前后端都按北京时间理解，不经过浏览器本地时区；
 * - 「不得早于入职日期」只有服务端拿得到员工档案，前端不猜（`utils/staff-application.ts` 已注明）；
 * - 交接说明选填，空白时 `buildResignationRequest` 直接省略该字段（服务端按 null 处理，契约第 20 行）；
 * - 审批同意**不等于**离职手续已办理：本页只负责提交申请（契约第 23 行）；
 * - 字段级红字只在点过「提交申请」之后才渲染（`submitAttempted` 闸门），
 *   提交前即使用户只填了部分字段也不飘红；
 * - 幂等键：同一份内容重试沿用同一个 `requestId`；网络中断 / 5xx 属于「结果未知」，
 *   **绝不提示提交成功**，也不能换键重试（否则会变成第二笔申请）。
 */
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import type { FormInstance } from 'ant-design-vue'
import { submitStaffApplication } from '../../api/staff-application'
import type { StaffFieldError, StaffSubmitReceipt } from '../../types/staff-application'
import {
  HANDOVER_PLAN_MAX_LENGTH,
  REASON_MAX_LENGTH,
  buildRequestId,
  buildResignationRequest,
  classifyStaffError,
  countCodePoints,
  staffApplicationLabel,
  validateResignationDraft,
} from '../../utils/staff-application'
import type { StaffErrorInfo, StaffErrorScope } from '../../utils/staff-application'
import { beijingNowWallClock } from '../../utils/leave'

defineOptions({ name: 'ResignationApplyView' })

/** 本页固定的业务类型：路径参数值同时用于接口前缀（契约第 28 行） */
const TYPE = 'resignation' as const

const router = useRouter()

/* ------------------------------- 表单状态 ------------------------------- */

const formRef = ref<FormInstance>()

const draft = reactive({
  /** `yyyy-MM-dd`（由 `a-date-picker` 的 `value-format` 保证） */
  effectiveDate: '',
  reason: '',
  /** 选填 */
  handoverPlan: '',
})

const submitting = ref(false)
const receipt = ref<StaffSubmitReceipt | null>(null)
const formAlert = ref<StaffErrorInfo | null>(null)
/** 403 / 401：服务端明确拒绝时不再允许重复提交同一份内容 */
const permissionDenied = ref(false)
/** 接口未接通（真实 404 驱动，接口上线后自动消失） */
const apiUnavailable = ref(false)

/** 字段级错误**只在被显式写入时出现**（本地校验失败或服务端 `data.fieldErrors`） */
const fieldErrors = ref<Partial<Record<StaffFieldError, string>>>({})

/**
 * 字段级红字的唯一闸门：只有点过「提交申请」之后才允许把 `fieldErrors` 渲染到表单项上。
 * 未点提交时用户只填了部分字段，不应看到任何飘红（也不改 antd 的 `validateTrigger`，
 * 否则提交时的整表校验会失效）。
 */
const submitAttempted = ref(false)

const reasonLength = computed(() => countCodePoints(draft.reason.trim()))
const planLength = computed(() => countCodePoints(draft.handoverPlan.trim()))

/** 北京时间「今天」，用于禁用过去的日期（字符串比较，不经浏览器时区） */
const beijingToday = ref(beijingNowWallClock().slice(0, 10))

/**
 * 幂等键。
 * 契约第 67、76 行：同键同内容返回原回执；同键换内容 409。
 * 因此「内容变了」就换新键，「内容没变」就沿用旧键。
 */
let requestId = ''
let requestSnapshot = ''

function snapshotOf(): string {
  return JSON.stringify([draft.effectiveDate, draft.reason.trim(), draft.handoverPlan.trim()])
}

function ensureRequestId(): string {
  const snapshot = snapshotOf()
  if (!requestId || snapshot !== requestSnapshot) {
    requestId = buildRequestId()
    requestSnapshot = snapshot
  }
  return requestId
}

function releaseRequestId() {
  requestId = ''
  requestSnapshot = ''
}

/* ------------------------------- 校验规则 ------------------------------- */

/** 只禁掉今天之前的日期：返回 true 表示禁用（用字符串比较，不经浏览器时区） */
function disabledDate(current: { format: (token: string) => string }): boolean {
  if (!current) return false
  return current.format('YYYY-MM-DD') < beijingToday.value
}

/** 清空日期时控件给出 null，模型统一收敛成空串，避免出现 `null` 参与字符串比较 */
function onDateChange(value: string | null) {
  draft.effectiveDate = value ?? ''
  clearFieldError('effectiveDate')
}

function currentIssues() {
  return validateResignationDraft({
    effectiveDate: draft.effectiveDate,
    reason: draft.reason,
    handoverPlan: draft.handoverPlan,
  })
}

/** 用户改动某个字段后清掉它上面的旧原因，避免误导 */
function clearFieldError(field: StaffFieldError) {
  if (!fieldErrors.value[field]) return
  const next = { ...fieldErrors.value }
  delete next[field]
  fieldErrors.value = next
}

/**
 * 业务规则校验器。
 * **空值直接放行** —— 空值由同一条 `a-form-item` 上的 `required` 规则负责，
 * 两个都报会得到两条重复提示。非空时才检查业务规则（日期下限、长度）。
 */
function validatorFor(field: StaffFieldError, isEmpty: () => boolean) {
  return {
    validator: async () => {
      if (isEmpty()) return Promise.resolve()
      const text = currentIssues().errors[field] ?? fieldErrors.value[field] ?? ''
      return text ? Promise.reject(text) : Promise.resolve()
    },
    trigger: 'change' as const,
  }
}

const rules = {
  effectiveDate: [
    { required: true, message: '请选择期望离职日期', trigger: 'change' as const },
    validatorFor('effectiveDate', () => !draft.effectiveDate),
  ],
  reason: [
    { required: true, message: '请填写离职原因', trigger: 'blur' as const },
    validatorFor('reason', () => draft.reason.trim().length === 0),
  ],
  // 交接说明选填：只有超长时才报错，因此没有 required 规则
  handoverPlan: [validatorFor('handoverPlan', () => draft.handoverPlan.trim().length === 0)],
}

/* ------------------------------- 提交 ------------------------------- */

function alertTypeOf(scope: StaffErrorScope): 'error' | 'warning' {
  return scope === 'permission' || scope === 'unknown-result' || scope === 'server' || scope === 'network'
    ? 'warning'
    : 'error'
}

async function goToMyApplications() {
  await router.push('/approvals/mine')
}

async function onSubmit() {
  // 字段级红字的闸门：点过提交之后才允许渲染 fieldErrors（必须在整表校验之前置位）
  submitAttempted.value = true
  if (submitting.value || receipt.value || permissionDenied.value) return
  formAlert.value = null
  apiUnavailable.value = false

  // 先把本地业务原因写进 fieldErrors，再交给 antd 校验：
  // 这样「从未被交互过」的字段在点提交后也会正确标红。
  const issues = currentIssues()
  fieldErrors.value = { ...fieldErrors.value, ...issues.errors }

  try {
    await formRef.value?.validate()
  } catch {
    // antd 已把原因渲染在对应字段下方，不再叠加全局提示
    return
  }
  if (!issues.ok) return

  const id = ensureRequestId()
  submitting.value = true
  try {
    const result = await submitStaffApplication(
      TYPE,
      buildResignationRequest(
        {
          effectiveDate: draft.effectiveDate,
          reason: draft.reason,
          handoverPlan: draft.handoverPlan,
        },
        id,
      ),
    )
    // 只有服务端明确返回回执才算提交成功
    receipt.value = result
    message.success('已提交')
  } catch (error) {
    const info = classifyStaffError(error)
    if (info.scope === 'unavailable') apiUnavailable.value = true
    if (info.scope === 'permission') permissionDenied.value = true
    if (info.fieldErrors) fieldErrors.value = { ...fieldErrors.value, ...info.fieldErrors }
    // 结果未知（网络中断 / 5xx）时保留幂等键；明确的失败才换新键。
    if (!info.keepRequestId) releaseRequestId()
    // 这里绝不设置 receipt：失败就是失败，不显示"提交成功"
    formAlert.value = info
  } finally {
    submitting.value = false
  }
}

function fillAnother() {
  receipt.value = null
  formAlert.value = null
  permissionDenied.value = false
  apiUnavailable.value = false
  fieldErrors.value = {}
  submitAttempted.value = false
  draft.effectiveDate = ''
  draft.reason = ''
  draft.handoverPlan = ''
  releaseRequestId()
  formRef.value?.clearValidate()
}
</script>

<template>
  <div class="oa-resignation">

    <!-- 接口未接通：由真实 404 驱动，接口上线后自动消失 -->
    <a-alert
      v-if="apiUnavailable"
      class="oa-resignation__notice"
      type="warning"
      show-icon
      message="离职申请接口尚未接通"
      description="后端还没有提供该提交接口，本页暂时无法真正提交。页面不会用演示数据代替真实结果。"
    />

    <!-- 提交成功回执 -->
    <a-card v-if="receipt" class="oa-resignation__card" :bordered="false">
      <a-result
        status="success"
        :title="`${staffApplicationLabel(TYPE)}申请已提交`"
        :sub-title="`申请编号：${receipt.applicationId}`"
      >
        <template #extra>
          <a-button type="primary" @click="goToMyApplications">查看我的申请</a-button>
          <a-button @click="fillAnother">再填一笔</a-button>
        </template>
      </a-result>
    </a-card>

    <!-- 表单 -->
    <a-card v-else class="oa-resignation__card" :bordered="false">
      <a-alert
        v-if="permissionDenied"
        class="oa-resignation__alert"
        type="error"
        show-icon
        message="没有提交权限"
        description="当前账号不具备离职申请的提交权限（leave.submit），或该操作不属于本人。请联系管理员确认权限后再提交。"
      />
      <a-alert
        v-else-if="formAlert"
        class="oa-resignation__alert"
        :type="alertTypeOf(formAlert.scope)"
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
        <a-form-item
          label="期望离职日期"
          name="effectiveDate"
          required
          :help="submitAttempted ? fieldErrors.effectiveDate : undefined"
          :validate-status="submitAttempted && fieldErrors.effectiveDate ? 'error' : undefined"
        >
          <a-date-picker
            v-model:value="draft.effectiveDate"
            class="oa-resignation__date"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            :disabled-date="disabledDate"
            placeholder="选择期望离职日期"
            @change="onDateChange"
          />
        </a-form-item>

        <a-form-item
          label="离职原因"
          name="reason"
          required
          :help="submitAttempted ? fieldErrors.reason : undefined"
          :validate-status="submitAttempted && fieldErrors.reason ? 'error' : undefined"
        >
          <a-textarea
            v-model:value="draft.reason"
            :rows="4"
            placeholder="请说明离职原因"
            @change="clearFieldError('reason')"
          />
          <div
            class="oa-resignation__counter"
            :class="{ 'oa-resignation__counter--over': reasonLength > REASON_MAX_LENGTH }"
          >
            {{ reasonLength }} / {{ REASON_MAX_LENGTH }}
            <span class="oa-resignation__hint">（按 Unicode 字符计数）</span>
          </div>
        </a-form-item>

        <a-form-item
          label="交接说明"
          name="handoverPlan"
          :help="submitAttempted ? fieldErrors.handoverPlan : undefined"
          :validate-status="submitAttempted && fieldErrors.handoverPlan ? 'error' : undefined"
        >
          <a-textarea
            v-model:value="draft.handoverPlan"
            :rows="4"
            placeholder="选填：待交接的工作、资料与对接人"
            @change="clearFieldError('handoverPlan')"
          />
          <div
            class="oa-resignation__counter"
            :class="{ 'oa-resignation__counter--over': planLength > HANDOVER_PLAN_MAX_LENGTH }"
          >
            {{ planLength }} / {{ HANDOVER_PLAN_MAX_LENGTH }}
            <span class="oa-resignation__hint">（按 Unicode 字符计数）</span>
          </div>
        </a-form-item>

        <a-form-item>
          <a-space>
            <a-button
              type="primary"
              html-type="submit"
              :loading="submitting"
              :disabled="submitting || permissionDenied"
            >
              {{ submitting ? '提交中…' : '提交申请' }}
            </a-button>
            <a-button :disabled="submitting" @click="router.push('/apply')">返回</a-button>
          </a-space>
          <div v-if="submitting" class="oa-resignation__hint">正在提交，请勿重复点击。</div>
        </a-form-item>
      </a-form>
    </a-card>
  </div>
</template>

<style scoped>
.oa-resignation {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
.oa-resignation__notice,
.oa-resignation__alert {
  margin-bottom: 0;
}
.oa-resignation__card {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}
.oa-resignation__date {
  width: 100%;
}
.oa-resignation__hint {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-resignation__counter {
  margin-top: 4px;
  text-align: right;
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-resignation__counter--over {
  color: var(--oa-semantic-error);
}
</style>
