<script setup lang="ts">
/**
 * 转正申请表单（`/apply/regularization`）。
 *
 * 本批范围：表单 + 本地校验 + 预计审批路径 + 提交回执。
 * **不含**详情、办理、撤回、我的申请列表（那些是后续独立任务）。
 *
 * 排版与「请假申请」(`LeaveApplyView.vue`) 对齐：单卡片表单 → 字段 → 预计审批路径 → 底部主/次按钮。
 *
 * 关键约定：
 * - 期望转正日期是**无时区日期**（`yyyy-MM-dd`），用 `value-format` 直接与后端字段对接，
 *   前后端都按北京时间理解，不经过浏览器本地时区；
 * - 「不得早于入职日期」只有服务端拿得到员工档案，前端不猜（`utils/staff-application.ts` 已注明）；
 * - 预计审批路径必须标注「预计」，且不能当作提交成功的保证（契约第 74 行）；
 * - 幂等键：同一份内容重试沿用同一个 `requestId`；网络中断 / 5xx 属于「结果未知」，
 *   **绝不提示提交成功**，也不能换键重试（否则会变成第二笔申请）。
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import type { FormInstance } from 'ant-design-vue'
import { previewStaffApplication, submitStaffApplication } from '../../api/staff-application'
import type {
  StaffFieldError,
  StaffPreviewNode,
  StaffPreviewResult,
  StaffSubmitReceipt,
} from '../../types/staff-application'
import {
  WORK_SUMMARY_MAX_LENGTH,
  buildRegularizationRequest,
  buildRequestId,
  classifyStaffError,
  countCodePoints,
  staffApplicationLabel,
  validateRegularizationDraft,
} from '../../utils/staff-application'
import type { StaffErrorInfo, StaffErrorScope } from '../../utils/staff-application'
import { beijingNowWallClock } from '../../utils/leave'

defineOptions({ name: 'RegularizationApplyView' })

/** 本页固定的业务类型：路径参数值同时用于接口前缀（契约第 28 行） */
const TYPE = 'regularization' as const

const router = useRouter()

/* ------------------------------- 表单状态 ------------------------------- */

const formRef = ref<FormInstance>()

const draft = reactive({
  /** `yyyy-MM-dd`（由 `a-date-picker` 的 `value-format` 保证） */
  effectiveDate: '',
  workSummary: '',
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

const summaryLength = computed(() => countCodePoints(draft.workSummary.trim()))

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
  return JSON.stringify([draft.effectiveDate, draft.workSummary.trim()])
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
  return validateRegularizationDraft({
    effectiveDate: draft.effectiveDate,
    workSummary: draft.workSummary,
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
    { required: true, message: '请选择期望转正日期', trigger: 'change' as const },
    validatorFor('effectiveDate', () => !draft.effectiveDate),
  ],
  workSummary: [
    { required: true, message: '请填写试用期工作小结', trigger: 'blur' as const },
    validatorFor('workSummary', () => draft.workSummary.trim().length === 0),
  ],
}

/* --------------------------- 预计审批路径 --------------------------- */

type PreviewState = 'idle' | 'loading' | 'ok' | 'error'
const previewState = ref<PreviewState>('idle')
const previewResult = ref<StaffPreviewResult | null>(null)
const previewError = ref<StaffErrorInfo | null>(null)

/** 预览不可作为提交保证，标题里必须带这两个字 */
const PREVIEW_LABEL = '预计'
const PREVIEW_NOTE =
  '由服务端按当前组织与申请信息实时解析，不是提交结果；实际审批人与节点以提交后的服务端分配为准。'

let previewTimer: ReturnType<typeof setTimeout> | null = null
/** 预览请求序号：只有最后一次发出的请求结果可以写回面板 */
let previewSeq = 0

function resetPreview() {
  previewState.value = 'idle'
  previewResult.value = null
  previewError.value = null
}

function previewNodes(): StaffPreviewNode[] {
  return previewResult.value?.estimatedNodes ?? []
}

async function loadPreview() {
  if (!draft.effectiveDate) {
    previewSeq += 1
    resetPreview()
    return
  }
  /*
   * 序号守卫：请求在飞时用户又改了日期，防抖会再发一次。
   * 不能「loading 就 return」——那样后一次请求不会发出，先回来的旧参数结果会写进面板。
   */
  const current = ++previewSeq
  previewState.value = 'loading'
  previewError.value = null
  try {
    // 契约第 34、74 行：预览接受与提交相同的表单（含 requestId），只读、不保留名额
    const result = await previewStaffApplication(
      TYPE,
      buildRegularizationRequest(
        { effectiveDate: draft.effectiveDate, workSummary: draft.workSummary },
        ensureRequestId(),
      ),
    )
    if (current !== previewSeq) return
    previewResult.value = result
    previewState.value = 'ok'
  } catch (error) {
    if (current !== previewSeq) return
    const info = classifyStaffError(error)
    if (info.scope === 'unavailable') apiUnavailable.value = true
    if (info.scope === 'permission') permissionDenied.value = true
    // 预览也会因为表单非法被拒：把服务端的字段级原因标到对应输入框上
    if (info.fieldErrors) fieldErrors.value = { ...fieldErrors.value, ...info.fieldErrors }
    previewResult.value = null
    previewState.value = 'error'
    previewError.value = info
  }
}

function schedulePreview() {
  if (previewTimer) clearTimeout(previewTimer)
  previewTimer = setTimeout(() => {
    void loadPreview()
  }, 350)
}

watch([() => draft.effectiveDate], () => {
  if (receipt.value) return
  schedulePreview()
})

onBeforeUnmount(() => {
  if (previewTimer) clearTimeout(previewTimer)
})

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
      buildRegularizationRequest(
        { effectiveDate: draft.effectiveDate, workSummary: draft.workSummary },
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
  draft.effectiveDate = ''
  draft.workSummary = ''
  resetPreview()
  releaseRequestId()
  formRef.value?.clearValidate()
}
</script>

<template>
  <div class="oa-regularization">

    <!-- 接口未接通：由真实 404 驱动，接口上线后自动消失 -->
    <a-alert
      v-if="apiUnavailable"
      class="oa-regularization__notice"
      type="warning"
      show-icon
      message="转正申请接口尚未接通"
      description="后端还没有提供该提交、预览接口，本页暂时无法真正提交。页面不会用演示数据代替真实结果。"
    />

    <!-- 提交成功回执 -->
    <a-card v-if="receipt" class="oa-regularization__card" :bordered="false">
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
    <a-card v-else class="oa-regularization__card" :bordered="false">
      <a-alert
        v-if="permissionDenied"
        class="oa-regularization__alert"
        type="error"
        show-icon
        message="没有提交权限"
        description="当前账号不具备转正申请的提交权限（leave.submit），或该操作不属于本人。请联系管理员确认权限后再提交。"
      />
      <a-alert
        v-else-if="formAlert"
        class="oa-regularization__alert"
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
          label="期望转正日期"
          name="effectiveDate"
          required
          :help="fieldErrors.effectiveDate"
          :validate-status="fieldErrors.effectiveDate ? 'error' : undefined"
        >
          <a-date-picker
            v-model:value="draft.effectiveDate"
            class="oa-regularization__date"
            value-format="YYYY-MM-DD"
            format="YYYY-MM-DD"
            :disabled-date="disabledDate"
            placeholder="选择期望转正日期"
            @change="onDateChange"
          />
        </a-form-item>

        <a-form-item
          label="试用期工作小结"
          name="workSummary"
          required
          :help="fieldErrors.workSummary"
          :validate-status="fieldErrors.workSummary ? 'error' : undefined"
        >
          <a-textarea
            v-model:value="draft.workSummary"
            :rows="6"
            placeholder="请填写试用期的工作成果与自我评价"
            @change="clearFieldError('workSummary')"
          />
          <div
            class="oa-regularization__counter"
            :class="{ 'oa-regularization__counter--over': summaryLength > WORK_SUMMARY_MAX_LENGTH }"
          >
            {{ summaryLength }} / {{ WORK_SUMMARY_MAX_LENGTH }}
            <span class="oa-regularization__hint">（按 Unicode 字符计数）</span>
          </div>
        </a-form-item>

        <!-- 预计审批路径 -->
        <a-form-item label="预计审批路径">
          <div class="oa-regularization__preview">
            <div class="oa-regularization__preview-head">
              <span class="oa-regularization__preview-title">{{ PREVIEW_LABEL }}</span>
              <span class="oa-regularization__hint oa-regularization__preview-note">{{ PREVIEW_NOTE }}</span>
              <a-button
                class="oa-regularization__refresh"
                size="small"
                :disabled="previewState === 'loading' || permissionDenied"
                @click="loadPreview"
              >
                重新获取
              </a-button>
            </div>

            <a-spin v-if="previewState === 'loading'" size="small" />

            <template v-else-if="previewState === 'ok' && previewResult">
              <ol v-if="previewNodes().length" class="oa-regularization__nodes">
                <li v-for="(node, index) in previewNodes()" :key="index">
                  <span class="oa-regularization__node-name">{{ node.nodeName }}</span>
                  <span v-if="node.assigneeName" class="oa-regularization__node-assignee">
                    {{ node.assigneeName }}
                  </span>
                </li>
              </ol>
              <span v-else class="oa-regularization__hint">服务端未返回预计节点。</span>
            </template>

            <template v-else-if="previewState === 'error'">
              <span class="oa-regularization__preview-error">
                获取预计审批路径失败：{{ previewError?.title }}。{{ previewError?.detail }}
              </span>
              <a-button class="oa-regularization__retry" size="small" @click="loadPreview">重试</a-button>
            </template>

            <span v-else class="oa-regularization__hint">选择期望转正日期后自动获取。</span>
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
          <div v-if="submitting" class="oa-regularization__hint">正在提交，请勿重复点击。</div>
        </a-form-item>
      </a-form>
    </a-card>
  </div>
</template>

<style scoped>
.oa-regularization {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
.oa-regularization__notice,
.oa-regularization__alert {
  margin-bottom: 0;
}
.oa-regularization__card {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}
.oa-regularization__date {
  width: 100%;
}
.oa-regularization__hint {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-regularization__counter {
  margin-top: 4px;
  text-align: right;
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-regularization__counter--over {
  color: var(--oa-semantic-error);
}
.oa-regularization__preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 12px;
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius);
}
.oa-regularization__preview-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-regularization__preview-title {
  color: var(--oa-semantic-warning);
  font-size: var(--oa-font-small);
}
.oa-regularization__preview-note {
  flex: 1 1 240px;
}
.oa-regularization__refresh {
  margin-left: auto;
}
.oa-regularization__nodes {
  margin: 0;
  padding-left: 20px;
  color: var(--oa-text);
}
.oa-regularization__nodes li {
  line-height: 1.8;
}
.oa-regularization__node-name {
  margin-right: 8px;
}
.oa-regularization__node-assignee {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-regularization__preview-error {
  color: var(--oa-semantic-error);
  font-size: var(--oa-font-small);
}
.oa-regularization__retry {
  align-self: flex-start;
}
</style>
