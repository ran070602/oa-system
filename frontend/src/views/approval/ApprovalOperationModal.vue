<script setup lang="ts">
/**
 * 通用审批扩展动作弹窗：转办 / 前加签 / 后加签 / 回退。
 *
 * 契约：`docs/api/approval-operations-implementation.md` 的「## 独立可选操作」一节。
 *
 * 业务约定（照契约，不要“顺手”改）：
 * - 四个动作各有**独立端点**，不是各业务 `complete` 的一部分；
 * - **意见必填**、最多 500 Unicode 码点；目标**只能一个**，且必须真正选中候选人；
 * - 转办 / 回退会改变任务归属，属于不可逆操作，确认按钮用 `danger`；弹窗本身已含原因填写，
 *   不再叠加二次确认（前端规范 §7 的二次确认要求由「填写原因」这一步承担）；
 * - 三个 POST 成功都不返回新状态：**本组件不发请求、不缓存状态**，只把输入交给父组件；
 *   父组件必须用新 taskId 重新读取列表与详情（旧 taskId 会被服务端判 409）。
 *
 * 候选人搜索是本组件唯一有网络请求的地方：服务端分页（默认 20 / 页），
 * 关键词用 300ms 防抖 + **请求序号守卫**丢弃迟到响应，滚动到底部加载下一页。
 */

import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { getApprovalCandidates } from '../../api/approval-operations'
import type {
  Candidate,
  CandidateAction,
  OperationBusinessType,
  OperationKind,
} from '../../types/approval-operation'
import {
  OPERATION_COMMENT_MAX_LENGTH,
  candidateActionOf,
  classifyOperationError,
  countCodePoints,
  operationCommentLabel,
  operationHint,
  operationLabel,
  validateOperationComment,
} from '../../utils/approval-operation'

const props = withDefaults(
  defineProps<{
    open: boolean
    kind: OperationKind
    businessType: OperationBusinessType
    /** 服务端最新返回的任务 ID（不透明字符串），不要沿用旧值 */
    taskId: string
    /** 对象说明，例如「张伟 · 请假 · 事假 · 11-12 09:00 ~ 11-13 17:00」 */
    subject?: string
    /** 提交中：禁用确认与关闭，避免重复提交 */
    submitting?: boolean
  }>(),
  { subject: '', submitting: false },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  /** 只上报收集到的输入；请求与失败处理由父组件完成 */
  submit: [payload: { kind: OperationKind; targetEmployeeId?: string; comment: string }]
}>()

/** 契约：候选人 size 默认 20、最大 100。这里固定 20，翻页由滚动触发 */
const CANDIDATE_PAGE_SIZE = 20
/** 姓名 / 工号都是短词，300ms 足以挡住逐字输入产生的无效请求 */
const SEARCH_DEBOUNCE_MS = 300

const formRef = ref<FormInstance>()
const formState = reactive<{ targetEmployeeId: string | undefined; comment: string }>({
  targetEmployeeId: undefined,
  comment: '',
})

const candidateRecords = ref<Candidate[]>([])
const candidateTotal = ref(0)
const candidatePage = ref(1)
const candidateLoading = ref(false)
const candidateError = ref('')
const candidateKeyword = ref('')
const selectedCandidate = ref<Candidate | null>(null)

let searchTimer: number | undefined
/** 请求序号：把迟到的旧关键词响应直接丢掉，避免下拉显示与输入框不一致 */
let candidateSeq = 0

const openModel = computed({
  get: () => props.open,
  set: (value: boolean) => emit('update:open', value),
})

/** 回退没有目标人，其余三个动作都要选候选人 */
const candidateAction = computed<CandidateAction | null>(() => candidateActionOf(props.kind))
const needsCandidate = computed(() => candidateAction.value !== null)
/** 转办与回退会改变任务归属，确认按钮用 danger */
const isDanger = computed(() => props.kind === 'TRANSFER' || props.kind === 'RETURN_PREVIOUS')
const commentLength = computed(() => countCodePoints(formState.comment.trim()))
const commentTooLong = computed(() => commentLength.value > OPERATION_COMMENT_MAX_LENGTH)
const hasMoreCandidates = computed(() => candidateRecords.value.length < candidateTotal.value)

/** 「姓名（工号 · 部门）」。缺失字段不拼出空括号 */
function candidateLabel(candidate: Candidate): string {
  const suffix = [candidate.employeeNo, candidate.departmentName]
    .map((part) => (part ?? '').trim())
    .filter((part) => part.length > 0)
    .join(' · ')
  return suffix ? `${candidate.employeeName}（${suffix}）` : candidate.employeeName
}

const candidateOptions = computed(() => {
  const list = [...candidateRecords.value]
  const selected = selectedCandidate.value
  // 换了关键词后，已选中的人可能不在当前结果里；补回选项，否则下拉会退化成裸 employeeId
  if (selected && !list.some((item) => item.employeeId === selected.employeeId)) {
    list.unshift(selected)
  }
  return list.map((item) => ({ value: item.employeeId, label: candidateLabel(item) }))
})

const rules = computed<Record<string, Rule[]>>(() => {
  const result: Record<string, Rule[]> = {
    comment: [
      {
        // 与纯函数同一口径：纯空白不算填写；超过 500 码点提前拦下（后端同样判 400）
        validator: async () => {
          const error = validateOperationComment(formState.comment)
          return error ? Promise.reject(error) : Promise.resolve()
        },
        trigger: 'blur',
      },
    ],
  }
  if (needsCandidate.value) {
    result.targetEmployeeId = [{ required: true, message: '请选择一名目标员工', trigger: 'change' }]
  }
  return result
})

function clearSearchTimer() {
  if (searchTimer !== undefined) {
    window.clearTimeout(searchTimer)
    searchTimer = undefined
  }
}

/**
 * 拉取候选人。
 * `reset` 为 true 时从第 1 页开始（换关键词 / 重试 / 重新打开弹窗），
 * 为 false 时追加下一页；页码只在成功后提交，失败不会跳过一页。
 */
async function loadCandidates(options: { reset: boolean }) {
  const action = candidateAction.value
  if (!action) return
  const seq = ++candidateSeq
  const targetPage = options.reset ? 1 : candidatePage.value + 1
  if (options.reset) {
    candidateRecords.value = []
    candidateTotal.value = 0
    candidateError.value = ''
  }
  candidateLoading.value = true
  try {
    const page = await getApprovalCandidates(props.businessType, props.taskId, {
      action,
      keyword: candidateKeyword.value.trim() || undefined,
      page: targetPage,
      size: CANDIDATE_PAGE_SIZE,
    })
    if (seq !== candidateSeq) return
    candidateRecords.value = options.reset
      ? page.records
      : [...candidateRecords.value, ...page.records]
    candidateTotal.value = page.total
    candidatePage.value = page.page
  } catch (error) {
    if (seq !== candidateSeq) return
    // 候选加载失败只影响下拉：给出可读原因 + 重试入口，不关闭弹窗、不影响已填意见
    candidateError.value = classifyOperationError(error).detail
  } finally {
    if (seq === candidateSeq) candidateLoading.value = false
  }
}

function retryCandidates() {
  void loadCandidates({ reset: candidateRecords.value.length === 0 })
}

/**
 * 记录当前选中的人，并在清空选择时把它从选项里摘掉。
 * 回调参数类型是 `SelectValue`（比 string 宽），按规范用 unknown 收窄，不用 any。
 */
function onTargetChange(value: unknown) {
  if (typeof value !== 'string' || !value) {
    selectedCandidate.value = null
    return
  }
  const hit = candidateRecords.value.find((item) => item.employeeId === value)
  if (hit) selectedCandidate.value = hit
}

function onSearch(value: string) {
  candidateKeyword.value = value
  clearSearchTimer()
  searchTimer = window.setTimeout(() => {
    void loadCandidates({ reset: true })
  }, SEARCH_DEBOUNCE_MS)
}

/** 下拉滚动到底部附近时自动加载下一页（服务端分页） */
function onPopupScroll(event: UIEvent) {
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  if (candidateLoading.value || !hasMoreCandidates.value) return
  if (target.scrollHeight - target.scrollTop - target.clientHeight > 24) return
  void loadCandidates({ reset: false })
}

function resetForm() {
  // 先作废在飞的候选请求，否则旧结果会落进新一轮弹窗
  candidateSeq += 1
  clearSearchTimer()
  formState.targetEmployeeId = undefined
  formState.comment = ''
  selectedCandidate.value = null
  candidateKeyword.value = ''
  candidateRecords.value = []
  candidateTotal.value = 0
  candidatePage.value = 1
  candidateLoading.value = false
  candidateError.value = ''
  void nextTick(() => formRef.value?.clearValidate())
}

watch(
  () => [props.open, props.kind, props.taskId, props.businessType] as const,
  ([open]) => {
    if (!open) return
    // 每次打开（或任务/动作变化）都重置输入并重新拉第一页候选人
    resetForm()
    if (needsCandidate.value) void loadCandidates({ reset: true })
  },
  // 挂载时就处于打开状态（父组件没用 v-if 包弹窗）时也要拉第一页
  { immediate: true },
)

onBeforeUnmount(clearSearchTimer)

function close() {
  if (props.submitting) return
  emit('update:open', false)
}

async function onConfirm() {
  if (props.submitting) return
  // 校验不通过就留在弹窗里，错误显示在表单上，不向上抛 submit
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  if (validateOperationComment(formState.comment)) return
  const targetEmployeeId = needsCandidate.value ? formState.targetEmployeeId : undefined
  // 必须真正选中一个人（只输入搜索词不算）
  if (needsCandidate.value && !targetEmployeeId) return
  emit('submit', {
    kind: props.kind,
    ...(targetEmployeeId ? { targetEmployeeId } : {}),
    comment: formState.comment.trim(),
  })
}
</script>

<template>
  <a-modal
    v-model:open="openModel"
    :title="`${operationLabel(kind)}审批`"
    :width="520"
    :confirm-loading="submitting"
    :ok-text="submitting ? '提交中…' : operationLabel(kind)"
    :ok-type="isDanger ? 'danger' : 'primary'"
    :cancel-button-props="{ disabled: submitting }"
    :mask-closable="false"
    :closable="!submitting"
    @ok="onConfirm"
    @cancel="close"
  >
    <p v-if="subject" class="oa-operation__subject">{{ subject }}</p>

    <a-alert
      class="oa-operation__hint"
      type="info"
      show-icon
      :message="operationHint(kind)"
    />

    <a-form ref="formRef" :model="formState" :rules="rules" layout="vertical">
      <a-form-item v-if="needsCandidate" label="目标员工" name="targetEmployeeId">
        <a-select
          v-model:value="formState.targetEmployeeId"
          :options="candidateOptions"
          :loading="candidateLoading"
          show-search
          allow-clear
          :filter-option="false"
          placeholder="输入姓名或工号搜索，再选择一人"
          @search="onSearch"
          @change="onTargetChange"
          @popup-scroll="onPopupScroll"
        >
          <template #notFoundContent>
            <a-spin v-if="candidateLoading" size="small" />
            <a-empty v-else description="没有符合条件的候选人" />
          </template>
        </a-select>
        <p v-if="candidateError" class="oa-operation__candidate-error">
          候选人加载失败：{{ candidateError }}
          <a-button type="link" size="small" :loading="candidateLoading" @click="retryCandidates">
            重试
          </a-button>
        </p>
        <p v-else-if="hasMoreCandidates" class="oa-operation__candidate-more">
          共 {{ candidateTotal }} 人，已加载 {{ candidateRecords.length }} 人，滚动下拉可加载更多
        </p>
      </a-form-item>

      <a-form-item :label="operationCommentLabel(kind)" name="comment">
        <a-textarea
          v-model:value="formState.comment"
          :rows="4"
          :placeholder="`请填写${operationLabel(kind)}原因（必填，最多 ${OPERATION_COMMENT_MAX_LENGTH} 字）`"
        />
        <p
          class="oa-operation__counter"
          :class="{ 'oa-operation__counter--over': commentTooLong }"
        >
          {{ commentLength }} / {{ OPERATION_COMMENT_MAX_LENGTH }}
        </p>
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<style scoped>
/* 弹窗内的一次性排版微调；颜色 / 字号 / 间距一律取主题令牌 */
.oa-operation__subject {
  margin: 0 0 var(--oa-space-sm);
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
.oa-operation__hint {
  margin-bottom: var(--oa-space);
}
.oa-operation__candidate-error {
  margin: var(--oa-space-xs) 0 0;
  color: var(--oa-semantic-error);
  font-size: var(--oa-font-caption);
}
.oa-operation__candidate-more {
  margin: var(--oa-space-xs) 0 0;
  color: var(--oa-text-tertiary);
  font-size: var(--oa-font-caption);
}
.oa-operation__counter {
  margin: var(--oa-space-xs) 0 0;
  color: var(--oa-text-tertiary);
  font-size: var(--oa-font-caption);
  text-align: right;
}
.oa-operation__counter--over {
  color: var(--oa-semantic-error);
}
</style>
