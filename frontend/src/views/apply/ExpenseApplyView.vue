<script setup lang="ts">
/**
 * 费用报销申请表单（`/apply/expense`）。
 *
 * 本批范围：表单 + 本地校验 + 预计审批路径 + 提交回执。
 * **不含**详情、办理、撤回、我的申请列表（审批中心由另一批接入）。
 *
 * 排版与同目录的 `OvertimeApplyView.vue` 对齐：单卡片表单 → 预算部门 / 金额 / 费用类型 →
 * 预计审批路径 → 底部主/次按钮 → 提交成功回执。
 *
 * 契约（`docs/api/approval-operations-implementation.md`「## 费用报销」）关键约定：
 * - 端点是 `/api/v1/expense-applications`，**与差旅报销 `/v1/travel-expenses` 是两套**；
 * - 部门数据复用现有组织接口 `GET /v1/departments/tree`（不新造接口），选择项显示部门名称、提交用部门 ID；
 * - 金额是**十进制字符串**：控件开 `string-mode`、校验走字符串（不经过 `Number()`），
 *   原样提交给后端 `BigDecimal`，避免大金额被浮点数舍入；
 * - 预计审批路径只渲染服务端 `estimatedNodes`（契约第 44 行，**没有** `durationHours`），
 *   并明确标注「预计…不是提交结果」；预算部门不改变审批路径；
 * - 幂等键：同一份内容重试沿用同一个 `requestId`；网络中断 / 5xx 属于「结果未知」，
 *   **绝不提示提交成功**，也不能换键重试（否则会变成第二笔申请）。
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import type { FormInstance } from 'ant-design-vue'
import { getDepartmentTree } from '../../api/organization'
import { previewExpenseApplication, submitExpenseApplication } from '../../api/expense'
import type {
  ExpenseApplicationPreview,
  ExpenseApplicationReceipt,
  ExpenseFieldError,
} from '../../types/expense'
import {
  EXPENSE_AMOUNT_DECIMALS,
  EXPENSE_AMOUNT_MAX_TEXT,
  EXPENSE_AMOUNT_MIN,
  EXPENSE_BUSINESS_LABEL,
  EXPENSE_TYPE_MAX_LENGTH,
  buildExpenseApplicationRequest,
  classifyExpenseApplicationError,
  flattenDepartmentOptions,
  formatAmountInput,
  validateExpenseDraft,
} from '../../utils/expense'
import type {
  ExpenseApplicationErrorInfo,
  ExpenseApplicationErrorScope,
  ExpenseDepartmentOption,
} from '../../utils/expense'
import { buildRequestId, countCodePoints } from '../../utils/leave'

defineOptions({ name: 'ExpenseApplyView' })

const router = useRouter()

/* ------------------------------- 表单状态 ------------------------------- */

const formRef = ref<FormInstance>()

const draft = reactive({
  /** 未选择预算部门时为 null；选中值就是 `org_department.id` */
  budgetDepartmentId: null as number | null,
  /** `a-input-number` 的 `string-mode` 产出十进制字符串；null 表示未填 */
  requestedAmount: null as number | string | null,
  expenseType: '',
})

const submitting = ref(false)
const receipt = ref<ExpenseApplicationReceipt | null>(null)
const formAlert = ref<ExpenseApplicationErrorInfo | null>(null)
/** 403 / 401：服务端明确拒绝时不再允许重复提交同一份内容 */
const permissionDenied = ref(false)
/** 接口未接通（真实 404 驱动，接口上线后自动消失） */
const apiUnavailable = ref(false)

/** 字段级错误**只在被显式写入时出现**（本地校验失败或服务端 `data.fieldErrors`） */
const fieldErrors = ref<Partial<Record<ExpenseFieldError, string>>>({})

const expenseTypeLength = computed(() => countCodePoints(draft.expenseType.trim()))
const amountText = computed(() => formatAmountInput(draft.requestedAmount))

/* ----------------------------- 预算部门（四态） ----------------------------- */

type DepartmentState = 'loading' | 'ok' | 'error'
const departmentState = ref<DepartmentState>('loading')
const departmentOptions = ref<ExpenseDepartmentOption[]>([])
const departmentError = ref<ExpenseApplicationErrorInfo | null>(null)

/** 组件卸载标记 + 请求序号：保证「卸载后不写 state」且乱序响应被丢弃 */
let disposed = false
let departmentSeq = 0

/**
 * 加载预算部门。
 * 复用现有组织接口（`ContactsView.vue` / 组织管理页在用），不新造部门接口。
 * 失败要区分「无权限」「接口未接通」和普通加载失败，并保留重试入口。
 */
async function loadDepartments(): Promise<void> {
  const current = ++departmentSeq
  departmentState.value = 'loading'
  departmentError.value = null

  try {
    const nodes = await getDepartmentTree()
    if (disposed || current !== departmentSeq) return
    // 接口没有返回任何部门时保持空数组：模板据此显示空态，不凭空造节点
    departmentOptions.value = flattenDepartmentOptions(Array.isArray(nodes) ? nodes : [])
    departmentState.value = 'ok'
    /*
     * 这次成功了就清掉上一次失败留下的页面级标志：否则用户重试成功后，
     * 下拉已经可用、页面却仍挂着「没有权限」红条且提交按钮永久禁用。
     */
    permissionDenied.value = false
    apiUnavailable.value = false
  } catch (error) {
    if (disposed || current !== departmentSeq) return
    departmentOptions.value = []
    const info = classifyExpenseApplicationError(error)
    departmentError.value = info
    departmentState.value = 'error'
    if (info.scope === 'permission') permissionDenied.value = true
    if (info.scope === 'unavailable') apiUnavailable.value = true
  }
}

/** 部门是否可用：只有「加载成功且至少有一个部门」才允许提交 */
const departmentReady = computed(
  () => departmentState.value === 'ok' && departmentOptions.value.length > 0,
)

void loadDepartments()

/* ------------------------------- 幂等键 ------------------------------- */

/** 表单内容快照：决定 `requestId` 何时更新，也决定预览何时重取 */
function snapshotOf(): string {
  return JSON.stringify([draft.budgetDepartmentId, amountText.value, draft.expenseType.trim()])
}

/**
 * 幂等键。
 * 契约第 42 行：同键同规范化内容返回原回执；同键换内容 409 `IDEMPOTENCY_KEY_REUSED`。
 * 因此「内容变了」就换新键，「内容没变」就沿用旧键（网络中断重试不会变成第二笔）。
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

function currentIssues() {
  return validateExpenseDraft(draft)
}

/** 用户改动某个字段后清掉它上面的旧原因，避免误导 */
function clearFieldError(field: ExpenseFieldError) {
  if (!fieldErrors.value[field]) return
  const next = { ...fieldErrors.value }
  delete next[field]
  fieldErrors.value = next
}

/**
 * 业务规则校验器。
 * **空值直接放行** —— 空值由同一条 `a-form-item` 上的 `required` 规则负责，
 * 两个都报会得到两条重复提示。非空时才检查业务规则（金额范围 / 码点长度）。
 */
function validatorFor(field: ExpenseFieldError, isEmpty: () => boolean) {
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
  budgetDepartmentId: [
    { required: true, message: '请选择预算部门', trigger: 'change' as const },
    validatorFor('budgetDepartmentId', () => draft.budgetDepartmentId === null),
  ],
  requestedAmount: [
    { required: true, message: '请填写报销金额', trigger: 'change' as const },
    validatorFor('requestedAmount', () => amountText.value === ''),
  ],
  expenseType: [
    { required: true, message: '请填写费用类型', trigger: 'blur' as const },
    validatorFor('expenseType', () => draft.expenseType.trim().length === 0),
  ],
}

/* --------------------------- 预计审批路径 --------------------------- */

type PreviewState = 'idle' | 'loading' | 'ok' | 'error'
const previewState = ref<PreviewState>('idle')
const previewResult = ref<ExpenseApplicationPreview | null>(null)
const previewError = ref<ExpenseApplicationErrorInfo | null>(null)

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

function previewNodes() {
  return previewResult.value?.estimatedNodes ?? []
}

async function loadPreview() {
  // 服务端会对同一份表单先做完整校验：字段没填全就预览只会拿到 400，因此本地先拦
  if (!currentIssues().ok) {
    previewSeq += 1
    resetPreview()
    return
  }
  /*
   * 序号守卫：请求在飞时用户又改了部门/金额/类型，防抖会再发一次。
   * 不能在这里「loading 就 return」——那样后一次请求不会发出，先回来的旧参数结果会写进面板，
   * 于是「预计审批路径」显示的是上一组表单内容的结果。
   */
  const current = ++previewSeq
  previewState.value = 'loading'
  previewError.value = null
  try {
    // 契约第 40 行：预览接受与提交相同的字段（含 requestId），只读、不产生单据
    const result = await previewExpenseApplication(
      buildExpenseApplicationRequest(draft, ensureRequestId()),
    )
    if (current !== previewSeq) return
    previewResult.value = result
    previewState.value = 'ok'
  } catch (error) {
    if (current !== previewSeq) return
    const info = classifyExpenseApplicationError(error)
    if (info.scope === 'unavailable') apiUnavailable.value = true
    if (info.scope === 'permission') permissionDenied.value = true
    // 预览也会因为字段非法被拒：把服务端的字段级原因标到对应输入框上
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

watch(
  [() => draft.budgetDepartmentId, () => draft.requestedAmount, () => draft.expenseType],
  () => {
    if (receipt.value) return
    schedulePreview()
  },
)

onBeforeUnmount(() => {
  disposed = true
  if (previewTimer) clearTimeout(previewTimer)
})

/* ------------------------------- 提交 ------------------------------- */

function alertTypeOf(scope: ExpenseApplicationErrorScope): 'error' | 'warning' {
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
  if (!departmentReady.value) return

  const id = ensureRequestId()
  submitting.value = true
  try {
    const result = await submitExpenseApplication(buildExpenseApplicationRequest(draft, id))
    // 只有服务端明确返回回执才算提交成功
    receipt.value = result
    message.success('已提交')
  } catch (error) {
    const info = classifyExpenseApplicationError(error)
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
  draft.budgetDepartmentId = null
  draft.requestedAmount = null
  draft.expenseType = ''
  resetPreview()
  releaseRequestId()
  formRef.value?.clearValidate()
}
</script>

<template>
  <div class="oa-expense-apply">

    <!-- 接口未接通：由真实 404 驱动，接口上线后自动消失 -->
    <a-alert
      v-if="apiUnavailable"
      class="oa-expense-apply__notice"
      type="warning"
      show-icon
      message="相关接口尚未接通"
      description="预算部门接口或费用报销的提交、预览接口尚未上线，本页暂时无法真正提交。页面不会用演示数据代替真实结果。"
    />

    <!-- 提交成功回执：与其它申请同形 -->
    <a-card v-if="receipt" class="oa-expense-apply__card" :bordered="false">
      <a-result
        status="success"
        :title="`${EXPENSE_BUSINESS_LABEL}申请已提交`"
        :sub-title="`申请编号：${receipt.applicationId}`"
      >
        <template #extra>
          <a-button type="primary" @click="goToMyApplications">查看我的申请</a-button>
          <a-button @click="fillAnother">再填一笔</a-button>
        </template>
      </a-result>
    </a-card>

    <!-- 表单 -->
    <a-card v-else class="oa-expense-apply__card" :bordered="false">
      <a-alert
        v-if="permissionDenied"
        class="oa-expense-apply__alert"
        type="error"
        show-icon
        message="没有权限"
        description="当前账号无权访问费用报销相关接口（提交需要 leave.submit，撤回需要 leave.withdraw），或该操作不属于本人。请联系管理员确认权限后再试。"
      />
      <a-alert
        v-else-if="formAlert"
        class="oa-expense-apply__alert"
        :type="alertTypeOf(formAlert.scope)"
        show-icon
        :message="formAlert.title"
        :description="formAlert.detail"
      />

      <a-form ref="formRef" :model="draft" :rules="rules" layout="vertical" @finish="onSubmit">
        <a-form-item
          label="预算部门"
          name="budgetDepartmentId"
          required
          :help="fieldErrors.budgetDepartmentId"
          :validate-status="fieldErrors.budgetDepartmentId ? 'error' : undefined"
        >
          <!-- 四态互斥：加载中 / 失败可重试 / 无部门可选 / 正常下拉 -->
          <div v-if="departmentState === 'loading'" class="oa-expense-apply__loading">
            <a-spin size="small" />
            <span class="oa-expense-apply__hint">正在加载预算部门…</span>
          </div>

          <div v-else-if="departmentState === 'error'" class="oa-expense-apply__load-error">
            <span class="oa-expense-apply__error-text">
              预算部门加载失败：{{ departmentError?.title }}。{{ departmentError?.detail }}
            </span>
            <a-button size="small" @click="loadDepartments">重试</a-button>
          </div>

          <div v-else-if="!departmentOptions.length" class="oa-expense-apply__load-error">
            <span class="oa-expense-apply__hint">
              服务端未返回任何部门，暂时无法选择预算部门。请联系管理员维护组织架构后再提交。
            </span>
            <a-button size="small" @click="loadDepartments">重新加载</a-button>
          </div>

          <template v-else>
            <a-select
              v-model:value="draft.budgetDepartmentId"
              class="oa-expense-apply__select"
              :options="departmentOptions"
              option-filter-prop="label"
              show-search
              placeholder="请选择预算部门（可输入部门名称搜索）"
              @change="clearFieldError('budgetDepartmentId')"
            />
            <span class="oa-expense-apply__hint">
              预算部门只用于费用归属，不影响审批路径。
            </span>
          </template>
        </a-form-item>

        <a-form-item
          label="报销金额"
          name="requestedAmount"
          required
          :help="fieldErrors.requestedAmount"
          :validate-status="fieldErrors.requestedAmount ? 'error' : undefined"
        >
          <!--
            金额控件开 string-mode：产出的是十进制字符串，避免大金额在 JS 里被舍入。
            上限不写成 :max —— 那样控件会在失焦时「静默」把金额改成上限值，
            用户看不到原因；这里改用下方校验给出明确提示（最大 9999999999999999.99）。
          -->
          <a-input-number
            v-model:value="draft.requestedAmount"
            class="oa-expense-apply__amount"
            string-mode
            :min="EXPENSE_AMOUNT_MIN"
            :precision="EXPENSE_AMOUNT_DECIMALS"
            placeholder="请输入报销金额"
            @change="clearFieldError('requestedAmount')"
          />
          <span class="oa-expense-apply__hint">
            单位：元，必须大于 0，最多 {{ EXPENSE_AMOUNT_DECIMALS }} 位小数，最大
            {{ EXPENSE_AMOUNT_MAX_TEXT }}。
          </span>
        </a-form-item>

        <a-form-item
          label="费用类型"
          name="expenseType"
          required
          :help="fieldErrors.expenseType"
          :validate-status="fieldErrors.expenseType ? 'error' : undefined"
        >
          <a-input
            v-model:value="draft.expenseType"
            placeholder="例如：办公用品、差旅杂费、业务招待"
            @change="clearFieldError('expenseType')"
          />
          <div
            class="oa-expense-apply__counter"
            :class="{ 'oa-expense-apply__counter--over': expenseTypeLength > EXPENSE_TYPE_MAX_LENGTH }"
          >
            {{ expenseTypeLength }} / {{ EXPENSE_TYPE_MAX_LENGTH }}
            <span class="oa-expense-apply__hint">（按 Unicode 字符计数）</span>
          </div>
        </a-form-item>

        <!-- 预计审批路径：只渲染服务端返回的 estimatedNodes -->
        <a-form-item label="预计审批路径">
          <div class="oa-expense-apply__preview">
            <div class="oa-expense-apply__preview-head">
              <span class="oa-expense-apply__preview-title">{{ PREVIEW_LABEL }}</span>
              <span class="oa-expense-apply__hint oa-expense-apply__preview-note">{{ PREVIEW_NOTE }}</span>
              <a-button
                class="oa-expense-apply__refresh"
                size="small"
                :disabled="previewState === 'loading' || permissionDenied"
                @click="loadPreview"
              >
                重新获取
              </a-button>
            </div>

            <a-spin v-if="previewState === 'loading'" size="small" />

            <template v-else-if="previewState === 'ok' && previewResult">
              <ol v-if="previewNodes().length" class="oa-expense-apply__nodes">
                <li v-for="(node, index) in previewNodes()" :key="index">
                  <span class="oa-expense-apply__node-name">{{ node.nodeName }}</span>
                  <span v-if="node.assigneeName" class="oa-expense-apply__node-assignee">
                    {{ node.assigneeName }}
                  </span>
                </li>
              </ol>
              <span v-else class="oa-expense-apply__hint">服务端未返回预计节点。</span>
            </template>

            <template v-else-if="previewState === 'error'">
              <span class="oa-expense-apply__preview-error">
                获取预计审批路径失败：{{ previewError?.title }}。{{ previewError?.detail }}
              </span>
              <a-button class="oa-expense-apply__retry" size="small" @click="loadPreview">重试</a-button>
            </template>

            <span v-else class="oa-expense-apply__hint">
              选择预算部门、填写金额与费用类型后自动获取。
            </span>
          </div>
        </a-form-item>

        <a-form-item>
          <a-space>
            <a-button
              type="primary"
              html-type="submit"
              :loading="submitting"
              :disabled="submitting || permissionDenied || !departmentReady"
            >
              {{ submitting ? '提交中…' : '提交申请' }}
            </a-button>
            <a-button :disabled="submitting" @click="router.push('/apply')">返回</a-button>
          </a-space>
          <div v-if="submitting" class="oa-expense-apply__hint">正在提交，请勿重复点击。</div>
          <div v-else-if="!departmentReady" class="oa-expense-apply__hint">
            预算部门不可用时无法提交，请先解决上方提示的问题。
          </div>
        </a-form-item>
      </a-form>
    </a-card>
  </div>
</template>

<style scoped>
.oa-expense-apply {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
.oa-expense-apply__notice,
.oa-expense-apply__alert {
  margin-bottom: 0;
}
.oa-expense-apply__card {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}
.oa-expense-apply__select,
.oa-expense-apply__amount {
  width: 100%;
}
.oa-expense-apply__loading {
  display: flex;
  align-items: center;
  gap: 8px;
}
.oa-expense-apply__load-error {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-expense-apply__error-text {
  flex: 1 1 320px;
  color: var(--oa-semantic-error);
  font-size: var(--oa-font-small);
}
.oa-expense-apply__hint {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-expense-apply__counter {
  margin-top: 4px;
  text-align: right;
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-expense-apply__counter--over {
  color: var(--oa-semantic-error);
}
.oa-expense-apply__preview {
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: 100%;
  padding: 12px;
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius);
}
.oa-expense-apply__preview-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-expense-apply__preview-title {
  color: var(--oa-semantic-warning);
  font-size: var(--oa-font-small);
}
.oa-expense-apply__preview-note {
  flex: 1 1 240px;
}
.oa-expense-apply__refresh {
  margin-left: auto;
}
.oa-expense-apply__nodes {
  margin: 0;
  padding-left: 20px;
  color: var(--oa-text);
}
.oa-expense-apply__nodes li {
  line-height: 1.8;
}
.oa-expense-apply__node-name {
  margin-right: 8px;
}
.oa-expense-apply__node-assignee {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-expense-apply__preview-error {
  color: var(--oa-semantic-error);
  font-size: var(--oa-font-small);
}
.oa-expense-apply__retry {
  align-self: flex-start;
}
</style>