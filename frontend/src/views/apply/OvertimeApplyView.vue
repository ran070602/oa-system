<script setup lang="ts">
/**
 * 加班申请表单（`/apply/overtime`）。
 *
 * 本批范围：表单 + 本地校验 + 预计审批路径与时长 + 提交回执。
 * **不含**详情、办理、撤回、我的申请列表（那些是后续独立任务）。
 *
 * 排版与「请假申请」(`LeaveApplyView.vue`) 对齐：单卡片表单 → 两列起止时间 →
 * 只读时长回显 → 事由 + 字数计数 → 预计审批路径 → 底部主/次按钮。
 *
 * 关键约定：
 * - 时间一律按 **Asia/Shanghai** 处理，不经过浏览器本地时区（见 `utils/leave.ts` 顶部说明）；
 * - 服务端要求分/秒为 0（整点），选择器把非 0 的分钟/秒与**今天已过去的整点**同时禁掉；
 * - 时长以服务端 `durationHours` 为准，拿不到时只显示本地即时回显值并标注「以服务端为准」；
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
  OvertimeType,
  StaffFieldError,
  StaffPreviewNode,
  StaffPreviewResult,
  StaffSubmitReceipt,
} from '../../types/staff-application'
import {
  OVERTIME_TYPE_OPTIONS,
  REASON_MAX_LENGTH,
  buildOvertimeRequest,
  buildRequestId,
  classifyStaffError,
  countCodePoints,
  durationHoursBetween,
  staffApplicationLabel,
  validateOvertimeDraft,
} from '../../utils/staff-application'
import type { StaffErrorInfo, StaffErrorScope } from '../../utils/staff-application'
import { beijingNowWallClock, pickerValueToWall, toWholeHourPickerValue } from '../../utils/leave'

defineOptions({ name: 'OvertimeApplyView' })

/** 本页固定的业务类型：路径参数值同时用于接口前缀（契约第 28 行） */
const TYPE = 'overtime' as const

const router = useRouter()

/* ------------------------------- 表单状态 ------------------------------- */

const formRef = ref<FormInstance>()

const draft = reactive({
  overtimeType: null as OvertimeType | null,
  startValue: '',
  endValue: '',
  reason: '',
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

const reasonLength = computed(() => countCodePoints(draft.reason.trim()))

/** 北京时间「今天」，用于日期与钟点的禁用（字符串比较，不经浏览器时区） */
const beijingToday = ref(beijingNowWallClock().slice(0, 10))

const startWall = computed(() => pickerValueToWall(draft.startValue))
const endWall = computed(() => pickerValueToWall(draft.endValue))

/** 即时回显的时长；落库以服务端 `durationHours` 为准 */
const localDurationHours = computed(() => {
  if (!startWall.value || !endWall.value) return 0
  if (endWall.value <= startWall.value) return 0
  return durationHoursBetween(startWall.value, endWall.value)
})

/** 表单内容快照：决定 `requestId` 何时更新，也决定预览何时重取 */
function snapshotOf(): string {
  return JSON.stringify([draft.overtimeType, startWall.value, endWall.value, draft.reason.trim()])
}

/**
 * 幂等键。
 * 契约第 67、76 行：同键同内容返回原回执；同键换内容 409。
 * 因此「内容变了」就换新键，「内容没变」就沿用旧键。
 */
let requestId = ''
let requestSnapshot = ''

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

/**
 * 时间粒度是一小时：把分钟、秒里所有非 0 的选项都禁掉。
 * 只靠 `minuteStep` 不够 —— 它只影响可选步长，面板仍可能带着"当前分钟"作为初值。
 *
 * 并且**今天已过去的整点也直接禁掉**：V1 不允许补提，面板里就点不出来，
 * 避免填完才被拦下。
 *
 * 注意 `current` 可能是 `null`：未选值时面板停在「今天」，此时才最需要禁掉已过去的整点。
 * 所以 `null` 一律按今天处理（实测 `vc-picker` 的 `DatetimePanel` 在无 value 时传的就是 `null`）。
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

function currentIssues() {
  return validateOvertimeDraft({
    overtimeType: draft.overtimeType,
    startWall: startWall.value,
    endWall: endWall.value,
    reason: draft.reason,
  })
}

/** 用户改动某个字段后清掉它上面的旧原因，避免误导 */
function clearFieldError(field: StaffFieldError) {
  if (!fieldErrors.value[field]) return
  const next = { ...fieldErrors.value }
  delete next[field]
  fieldErrors.value = next
}

/** 单选组只关心「值变了」：把事件对象挡在组件方法之外，避免把事件当字段名传进去 */
function clearOvertimeTypeError() {
  clearFieldError('overtimeType')
}

/**
 * 业务规则校验器。
 * **空值直接放行** —— 空值由同一条 `a-form-item` 上的 `required` 规则负责，
 * 两个都报会得到两条重复提示。非空时才检查业务规则（整点、先后顺序、过去时间、长度）。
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
  overtimeType: [{ required: true, message: '请选择加班类型', trigger: 'change' as const }],
  startValue: [
    { required: true, message: '请选择开始时间', trigger: 'change' as const },
    validatorFor('startTime', () => !draft.startValue),
  ],
  endValue: [
    { required: true, message: '请选择结束时间', trigger: 'change' as const },
    validatorFor('endTime', () => !draft.endValue),
  ],
  reason: [
    { required: true, message: '请填写加班事由', trigger: 'blur' as const },
    validatorFor('reason', () => draft.reason.trim().length === 0),
  ],
}

/* --------------------------- 预计审批路径与时长 --------------------------- */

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

function showPreview() {
  previewState.value = 'ok'
  previewError.value = null
}

function previewNodes(): StaffPreviewNode[] {
  return previewResult.value?.estimatedNodes ?? []
}

/** 服务端返回的时长；为 null 表示这次预览拿不到，只能回显本地值 */
const serverDurationHours = computed(() => previewResult.value?.durationHours ?? null)

async function loadPreview() {
  const overtimeType = draft.overtimeType
  if (!overtimeType || !startWall.value || !endWall.value || endWall.value <= startWall.value) {
    previewSeq += 1
    resetPreview()
    return
  }
  /*
   * 序号守卫：请求在飞时用户又改了类型/时间，防抖会再发一次。
   * 不能在这里「loading 就 return」——那样后一次请求不会发出，先回来的旧参数结果会写进面板，
   * 于是「预计审批路径」显示的是上一组时间的结果。
   */
  const current = ++previewSeq
  previewState.value = 'loading'
  previewError.value = null
  try {
    // 契约第 34、74 行：预览接受与提交相同的表单（含 requestId），只读、不保留名额
    const result = await previewStaffApplication(
      TYPE,
      buildOvertimeRequest(
        {
          overtimeType,
          startWall: startWall.value,
          endWall: endWall.value,
          reason: draft.reason,
        },
        ensureRequestId(),
      ),
    )
    if (current !== previewSeq) return
    previewResult.value = result
    showPreview()
  } catch (error) {
    if (current !== previewSeq) return
    const info = classifyStaffError(error)
    if (info.scope === 'unavailable') apiUnavailable.value = true
    if (info.scope === 'permission') permissionDenied.value = true
    // 预览也会因为时间非法被拒：把服务端的字段级原因标到对应输入框上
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

watch([() => draft.overtimeType, startWall, endWall], () => {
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

  const overtimeType = draft.overtimeType
  if (!overtimeType) return

  const id = ensureRequestId()
  submitting.value = true
  try {
    const result = await submitStaffApplication(
      TYPE,
      buildOvertimeRequest(
        {
          overtimeType,
          startWall: startWall.value,
          endWall: endWall.value,
          reason: draft.reason,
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
    // 结果未知（网络中断 / 5xx）时保留幂等键；明确的失败才换新键，
    // 否则「改了内容还用旧键」会被服务端判 409。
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
  draft.overtimeType = null
  draft.startValue = ''
  draft.endValue = ''
  draft.reason = ''
  resetPreview()
  releaseRequestId()
  formRef.value?.clearValidate()
}
</script>

<template>
  <div class="oa-overtime">

    <!-- 接口未接通：由真实 404 驱动，接口上线后自动消失 -->
    <a-alert
      v-if="apiUnavailable"
      class="oa-overtime__notice"
      type="warning"
      show-icon
      message="加班申请接口尚未接通"
      description="后端还没有提供该提交、预览接口，本页暂时无法真正提交。页面不会用演示数据代替真实结果。"
    />

    <!-- 提交成功回执 -->
    <a-card v-if="receipt" class="oa-overtime__card" :bordered="false">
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
    <a-card v-else class="oa-overtime__card" :bordered="false">
      <a-alert
        v-if="permissionDenied"
        class="oa-overtime__alert"
        type="error"
        show-icon
        message="没有提交权限"
        description="当前账号不具备加班申请的提交权限（leave.submit），或该操作不属于本人。请联系管理员确认权限后再提交。"
      />
      <a-alert
        v-else-if="formAlert"
        class="oa-overtime__alert"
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
          label="加班类型"
          name="overtimeType"
          required
          :help="fieldErrors.overtimeType"
          :validate-status="fieldErrors.overtimeType ? 'error' : undefined"
        >
          <a-radio-group
            v-model:value="draft.overtimeType"
            button-style="solid"
            @change="clearOvertimeTypeError"
          >
            <a-radio-button v-for="item in OVERTIME_TYPE_OPTIONS" :key="item.value" :value="item.value">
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
                class="oa-overtime__picker"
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
                class="oa-overtime__picker"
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

        <a-form-item label="加班时长">
          <div class="oa-overtime__duration">
            <template v-if="serverDurationHours !== null">
              <strong>{{ serverDurationHours }} 小时</strong>
              <span class="oa-overtime__hint">服务端按起止之间的自然小时计算。</span>
            </template>
            <template v-else>
              <strong>{{ localDurationHours > 0 ? `${localDurationHours} 小时` : '—' }}</strong>
              <span class="oa-overtime__hint">本地即时回显（未取到服务端时长时显示），最终以服务端为准。</span>
            </template>
          </div>
        </a-form-item>

        <a-form-item
          label="加班事由"
          name="reason"
          required
          :help="fieldErrors.reason"
          :validate-status="fieldErrors.reason ? 'error' : undefined"
        >
          <a-textarea
            v-model:value="draft.reason"
            :rows="4"
            placeholder="请说明加班原因与工作内容"
            @change="clearFieldError('reason')"
          />
          <div
            class="oa-overtime__counter"
            :class="{ 'oa-overtime__counter--over': reasonLength > REASON_MAX_LENGTH }"
          >
            {{ reasonLength }} / {{ REASON_MAX_LENGTH }}
            <span class="oa-overtime__hint">（按 Unicode 字符计数）</span>
          </div>
        </a-form-item>

        <!-- 预计审批路径 -->
        <a-form-item label="预计审批路径">
          <div class="oa-overtime__preview">
            <div class="oa-overtime__preview-head">
              <span class="oa-overtime__preview-title">{{ PREVIEW_LABEL }}</span>
              <span class="oa-overtime__hint oa-overtime__preview-note">{{ PREVIEW_NOTE }}</span>
              <a-button
                class="oa-overtime__refresh"
                size="small"
                :disabled="previewState === 'loading' || permissionDenied"
                @click="loadPreview"
              >
                重新获取
              </a-button>
            </div>

            <a-spin v-if="previewState === 'loading'" size="small" />

            <template v-else-if="previewState === 'ok' && previewResult">
              <ol v-if="previewNodes().length" class="oa-overtime__nodes">
                <li v-for="(node, index) in previewNodes()" :key="index">
                  <span class="oa-overtime__node-name">{{ node.nodeName }}</span>
                  <span v-if="node.assigneeName" class="oa-overtime__node-assignee">
                    {{ node.assigneeName }}
                  </span>
                </li>
              </ol>
              <span v-else class="oa-overtime__hint">服务端未返回预计节点。</span>
            </template>

            <template v-else-if="previewState === 'error'">
              <span class="oa-overtime__preview-error">
                获取预计审批路径失败：{{ previewError?.title }}。{{ previewError?.detail }}
              </span>
              <a-button class="oa-overtime__retry" size="small" @click="loadPreview">重试</a-button>
            </template>

            <span v-else class="oa-overtime__hint">选择加班类型与起止时间后自动获取。</span>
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
          <div v-if="submitting" class="oa-overtime__hint">正在提交，请勿重复点击。</div>
        </a-form-item>
      </a-form>
    </a-card>
  </div>
</template>

<style scoped>
.oa-overtime {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
.oa-overtime__notice,
.oa-overtime__alert {
  margin-bottom: 0;
}
.oa-overtime__card {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}
.oa-overtime__picker {
  width: 100%;
}
.oa-overtime__duration {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-overtime__hint {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-overtime__counter {
  margin-top: 4px;
  text-align: right;
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-overtime__counter--over {
  color: var(--oa-semantic-error);
}
.oa-overtime__preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 12px;
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius);
}
.oa-overtime__preview-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-overtime__preview-title {
  color: var(--oa-semantic-warning);
  font-size: var(--oa-font-small);
}
.oa-overtime__preview-note {
  flex: 1 1 240px;
}
.oa-overtime__refresh {
  margin-left: auto;
}
.oa-overtime__nodes {
  margin: 0;
  padding-left: 20px;
  color: var(--oa-text);
}
.oa-overtime__nodes li {
  line-height: 1.8;
}
.oa-overtime__node-name {
  margin-right: 8px;
}
.oa-overtime__node-assignee {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-overtime__preview-error {
  color: var(--oa-semantic-error);
  font-size: var(--oa-font-small);
}
.oa-overtime__retry {
  align-self: flex-start;
}
</style>
