<script setup lang="ts">
/**
 * 审批中心（`/approvals/todo` · `/approvals/mine` · `/approvals/done` 三条真实路由共用本组件）。
 *
 * 版面：**左栏任务卡片列表 + 右栏申请详情与审批流程**（排版稿见 `design-mockups/`）。
 * 选中卡片即在右栏查看详情，不再使用抽屉；卡片与详情共用同一份列表数据，字段与接口契约不变。
 *
 * 第一批已接入（真实数据）：待我处理、我的申请。
 * 第二批准备（接口尚未实现，**真实模式下会如实显示「接口尚未接通」**）：
 * - 我已审批：`GET /approval-tasks?scope=done`；
 * - 详情：`GET /leave-applications/{applicationId}`（完整表单 + 当前节点 + 审批历史）；
 * - 同意 / 驳回：`POST /approval-tasks/{taskId}/complete`；
 * - 撤回：`POST /leave-applications/{applicationId}/withdraw`。
 *
 * 已确认规则：
 * - **驳回意见必填且不能为空白，同意意见选填**；
 * - 流程结束前申请人可撤回，**包括等待后续审批节点期间**（层级由后端解析，前端不假设级数）；撤回成功后当前待办应结束；
 * - 操作按钮**只以服务端实时返回的 `allowedActions` 为准**，前端不按状态推断；
 * - 办理或撤回成功后**重新读取**列表与详情；遇到状态竞争提示并刷新，不自行推断最终状态；
 * - 已办同时展示**本人的办理结果**与**申请最终状态**（两个字段分开）。
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Modal, message } from 'ant-design-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import LeaveActionModal from './LeaveActionModal.vue'
import LeaveTaskCard from './LeaveTaskCard.vue'
import LeaveDetailPane from './LeaveDetailPane.vue'
import {
  completeApprovalTask,
  getLeaveDetail,
  getMyDoneTasks,
  getMyLeaveApplications,
  getMyTodoTasks,
  withdrawLeaveApplication,
} from '../../api/leave'
import {
  completeBusinessTripTask,
  completeTravelExpenseTask,
  getBusinessTripDetail,
  getBusinessTripDone,
  getBusinessTripTodo,
  getMyBusinessTrips,
  getMyTravelExpenses,
  getTravelExpenseDetail,
  getTravelExpenseDone,
  getTravelExpenseTodo,
  withdrawBusinessTrip,
  withdrawTravelExpense,
} from '../../api/travel'
import type {
  ExpenseDetail,
  ExpenseDonePage,
  ExpensePage,
  TripDetail,
  TripDonePage,
  TripPage,
} from '../../types/travel'
import type { PageResult } from '../../types/api'
import type { LeaveDoneItem, LeaveSummary, LeaveTodoItem } from '../../types/leave'
import type { StaffApplicationType, StaffDoneItem, StaffSummary } from '../../types/staff-application'
import type { ExpenseApplicationDone, ExpenseApplicationSummary } from '../../types/expense'
import type { OperationBusinessType, OperationKind } from '../../types/approval-operation'
import {
  completeStaffTask,
  getMyStaffApplications,
  getStaffApplicationDetail,
  getStaffDoneTasks,
  getStaffTodoTasks,
  withdrawStaffApplication,
} from '../../api/staff-application'
import {
  completeExpenseTask,
  getExpenseDone,
  getExpenseDetail,
  getExpenseTodo,
  getMyExpenseApplications,
  withdrawExpenseApplication,
} from '../../api/expense'
import { addSignTask, returnPreviousTask, transferTask } from '../../api/approval-operations'
import ApprovalOperationModal from './ApprovalOperationModal.vue'
import { classifyExpenseError } from '../../utils/expense'
import { classifyOperationError, operationLabel, positionOf, validateOperationComment } from '../../utils/approval-operation'
import {
  APPROVAL_BUSINESS_LABEL,
  APPROVAL_BUSINESS_ORDER,
  approvalRowSubject,
  isStaffBusiness,
  normalizeExpenseDetail,
  normalizeExpenseDoneRow,
  normalizeExpenseRow,
  normalizeGeneralExpenseDetail,
  normalizeGeneralExpenseDoneRow,
  normalizeGeneralExpenseRow,
  normalizeLeaveDetail,
  normalizeLeaveRow,
  normalizeStaffDetail,
  normalizeStaffDoneRow,
  normalizeStaffRow,
  normalizeTripDetail,
  normalizeTripDoneRow,
  normalizeTripRow,
  sliceApprovalPage,
} from '../../utils/approval-merge'
import type { ApprovalBusiness, ApprovalDetail, ApprovalRow } from '../../utils/approval-merge'
import { approvalActionLabel, buildCompleteRequest, classifyLeaveError, formatDuration, leaveTypeLabel, wireToDisplay } from '../../utils/leave'
import { classifyStaffError } from '../../utils/staff-application'
import { tripTypeLabel } from '../../utils/travel'
import type { ApprovalActionKind, LeaveErrorInfo } from '../../utils/leave'
import { approvalWorkbenchLabels, oaPaginationDefaults } from '../../theme'

defineOptions({ name: 'ApprovalCenterView' })

const route = useRoute()
const router = useRouter()

type TabKey = 'todo' | 'mine' | 'done'
/** 三个页签、三类业务共用同一种归一化行（见 `utils/approval-merge.ts`） */
type Row = ApprovalRow

interface TabConfig { key: TabKey; label: string; path: string }

const tabs: TabConfig[] = [
  { key: 'todo', label: approvalWorkbenchLabels.todo, path: '/approvals/todo' },
  { key: 'mine', label: approvalWorkbenchLabels.mine, path: '/approvals/mine' },
  { key: 'done', label: approvalWorkbenchLabels.done, path: '/approvals/done' },
]

const activeTabKey = computed<TabKey>(() => {
  const key = route.path.split('/').pop()
  return key === 'mine' || key === 'done' ? key : 'todo'
})

/* ------------------------------ 列表状态 ------------------------------ */

const rows = ref<Row[]>([])
const loading = ref(false)
const errorInfo = ref<LeaveErrorInfo | null>(null)
const permissionDenied = ref(false)
const apiUnavailable = ref(false)
let requestSeq = 0

const pagination = reactive<TablePaginationConfig>({
  ...oaPaginationDefaults,
  current: 1,
  total: 0,
})

const rowKeyOf = (row: Row) => row.key

/**
 * 某一类业务单独失败时的说明（例如差旅报销的审批端点尚未部署）。
 * **不阻塞其余两类**：能拿到真实数据的业务照常展示，失败的那类如实标注，不假装有数据。
 */
const sourceNotices = ref<string[]>([])

/** 后端单次分页上限（size ≤ 100），超过要翻页累加 */
const MAX_SOURCE_PAGE_SIZE = 100

interface SourcePage<T> {
  records: T[]
  total: number
}

/**
 * 从**单个来源**取前 `need` 条。
 *
 * 归并要拿到全局前 `need` 条，只需要每个来源各取自己前 `need` 条
 * （不在自己那类前 N 名的记录不可能进入全局前 N 名），所以 `need ≤ 100` 时**一次请求就够**。
 * 只有超过后端单次上限（size ≤ 100）时才按 100 一页累加。
 */
async function fetchSourceRows<T>(
  fetchPage: (page: number, size: number) => Promise<SourcePage<T>>,
  need: number,
): Promise<SourcePage<T>> {
  if (need <= MAX_SOURCE_PAGE_SIZE) {
    const result = await fetchPage(1, need)
    return { records: (result.records ?? []).slice(0, need), total: result.total ?? 0 }
  }

  const records: T[] = []
  let total = 0
  let page = 1
  for (;;) {
    const size = Math.min(need - records.length, MAX_SOURCE_PAGE_SIZE)
    if (size <= 0) break
    const result = await fetchPage(page, size)
    total = result.total ?? 0
    const pageRecords = result.records ?? []
    records.push(...pageRecords)
    if (!pageRecords.length || records.length >= need || records.length >= total) break
    page += 1
  }
  return { records: records.slice(0, need), total }
}

/** 按「业务 × 页签」取数并归一。抛错由调用方按来源分别兜住 */
async function fetchSource(business: ApprovalBusiness, tab: TabKey, need: number): Promise<SourcePage<Row>> {
  if (business === 'leave') {
    if (tab === 'todo') {
      const r = await fetchSourceRows<LeaveTodoItem>((page, size) => getMyTodoTasks({ page, size }), need)
      return { records: r.records.map((row) => normalizeLeaveRow(row, leaveTypeLabel)), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<LeaveDoneItem>((page, size) => getMyDoneTasks({ page, size }), need)
      return { records: r.records.map((row) => normalizeLeaveRow(row, leaveTypeLabel)), total: r.total }
    }
    const r = await fetchSourceRows<LeaveSummary>((page, size) => getMyLeaveApplications({ page, size }), need)
    return { records: r.records.map((row) => normalizeLeaveRow(row, leaveTypeLabel)), total: r.total }
  }

  /*
   * 人事三类（加班 / 转正 / 离职）共用后端 `/staff-applications/{type}`：
   * 这里按业务名直接当 `{type}` 用（两者的取值集合一致），不必再维护一张映射表。
   */
  if (isStaffBusiness(business)) {
    const type = business as StaffApplicationType
    if (tab === 'todo') {
      const r = await fetchSourceRows<StaffSummary>((page, size) => getStaffTodoTasks(type, { page, size }), need)
      return { records: r.records.map((row) => normalizeStaffRow(row, business)), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<StaffDoneItem>((page, size) => getStaffDoneTasks(type, { page, size }), need)
      return { records: r.records.map((row) => normalizeStaffDoneRow(row, business)), total: r.total }
    }
    const r = await fetchSourceRows<StaffSummary>((page, size) => getMyStaffApplications(type, { page, size }), need)
    return { records: r.records.map((row) => normalizeStaffRow(row, business)), total: r.total }
  }

  /* 普通费用报销（`/expense-applications`）：与差旅报销是两套端点与数据表 */
  if (business === 'expense') {
    if (tab === 'todo') {
      const r = await fetchSourceRows<ExpenseApplicationSummary>((page, size) => getExpenseTodo({ page, size }), need)
      return { records: r.records.map(normalizeGeneralExpenseRow), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<ExpenseApplicationDone>((page, size) => getExpenseDone({ page, size }), need)
      return { records: r.records.map(normalizeGeneralExpenseDoneRow), total: r.total }
    }
    const r = await fetchSourceRows<ExpenseApplicationSummary>(
      (page, size) => getMyExpenseApplications({ page, size }),
      need,
    )
    return { records: r.records.map(normalizeGeneralExpenseRow), total: r.total }
  }

  if (business === 'business-trip') {
    if (tab === 'todo') {
      const r = await fetchSourceRows<TripPage['records'][number]>((page, size) => getBusinessTripTodo({ page, size }), need)
      return { records: r.records.map((row) => normalizeTripRow(row, tripTypeLabel)), total: r.total }
    }
    if (tab === 'done') {
      const r = await fetchSourceRows<TripDonePage['records'][number]>((page, size) => getBusinessTripDone({ page, size }), need)
      return { records: r.records.map((row) => normalizeTripDoneRow(row, tripTypeLabel)), total: r.total }
    }
    const r = await fetchSourceRows<TripPage['records'][number]>((page, size) => getMyBusinessTrips({ page, size }), need)
    return { records: r.records.map((row) => normalizeTripRow(row, tripTypeLabel)), total: r.total }
  }

  if (tab === 'todo') {
    const r = await fetchSourceRows<ExpensePage['records'][number]>((page, size) => getTravelExpenseTodo({ page, size }), need)
    return { records: r.records.map((row) => normalizeExpenseRow(row, tripTypeLabel)), total: r.total }
  }
  if (tab === 'done') {
    const r = await fetchSourceRows<ExpenseDonePage['records'][number]>((page, size) => getTravelExpenseDone({ page, size }), need)
    return { records: r.records.map((row) => normalizeExpenseDoneRow(row, tripTypeLabel)), total: r.total }
  }
  const r = await fetchSourceRows<ExpensePage['records'][number]>((page, size) => getMyTravelExpenses({ page, size }), need)
  return { records: r.records.map((row) => normalizeExpenseRow(row, tripTypeLabel)), total: r.total }
}

async function load() {
  const seq = ++requestSeq
  loading.value = true
  errorInfo.value = null
  permissionDenied.value = false
  apiUnavailable.value = false
  sourceNotices.value = []
  try {
    const pageSize = pagination.pageSize ?? 10
    const current = pagination.current ?? 1
    // 归并需要每类各取「当前页之前的全部 + 本页」
    const need = current * pageSize

    // 七类业务各自独立请求：一类失败不影响其余来源继续展示
    const settled = await Promise.all(
      APPROVAL_BUSINESS_ORDER.map(async (business) => {
        try {
          const result = await fetchSource(business, activeTabKey.value, need)
          return { business, rows: result.records, total: result.total, error: null as LeaveErrorInfo | null }
        } catch (error) {
          return { business, rows: [] as Row[], total: 0, error: classifyBusinessError(business, error) }
        }
      }),
    )
    if (seq !== requestSeq) return

    const succeeded = settled.filter((item) => !item.error)
    if (!succeeded.length) {
      // 全部来源都失败：按第一个失败的口径给整页状态，而不是显示一个空列表
      const first = settled[0].error
      rows.value = []
      pagination.total = 0
      selectedKey.value = ''
      detailRow.value = null
      detailData.value = null
      if (first && first.scope === 'permission') permissionDenied.value = true
      else if (first && first.scope === 'unavailable') apiUnavailable.value = true
      else errorInfo.value = first
      return
    }

    // 按固定业务顺序传入，归并的并列 tiebreak 才稳定
    const lists = APPROVAL_BUSINESS_ORDER.map(
      (business) => settled.find((item) => item.business === business)?.rows ?? [],
    )
    rows.value = sliceApprovalPage(lists, current, pageSize)
    pagination.total = succeeded.reduce((sum, item) => sum + item.total, 0)
    sourceNotices.value = settled
      .filter((item) => item.error)
      .map((item) => `${APPROVAL_BUSINESS_LABEL[item.business]}：${item.error?.title}，${item.error?.detail}`)

    // 办完/撤回最后一页的最后一条后，当前页会变空但总数仍 > 0：回退到最后一个有数据的页
    const totalPages = Math.max(1, Math.ceil((pagination.total ?? 0) / pageSize))
    if (!rows.value.length && current > totalPages) {
      pagination.current = totalPages
      // 用 return 把这次重载纳入同一个 Promise，调用方（刷新 / 动作收尾）拿到的才是最终结果
      return load()
    }
    syncSelection()
  } catch (error) {
    if (seq !== requestSeq) return
    const info = classifyLeaveError(error)
    rows.value = []
    pagination.total = 0
    selectedKey.value = ''
    detailRow.value = null
    detailData.value = null
    if (info.scope === 'permission') permissionDenied.value = true
    else if (info.scope === 'unavailable') apiUnavailable.value = true
    else errorInfo.value = info
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

/**
 * 重新读取列表与当前详情。
 *
 * 两个入口共用：页签右上角的刷新按钮，以及「办理 / 撤回完成后」的收尾 ——
 * 都必须是列表 + 详情一起重读，避免右栏停在过期的 `allowedActions` 与流程节点上。
 */
async function refreshAll() {
  await load()
  if (detailRow.value) await loadDetail(detailRow.value)
}

function onPageChange(page: number, pageSize: number) {
  pagination.current = page
  pagination.pageSize = pageSize
  void load()
}

function onTabChange(key: string) {
  const target = tabs.find((item) => item.key === key)
  if (target && target.path !== route.path) void router.push(target.path)
}

watch([activeTabKey], () => {
  pagination.current = 1
  // 先清空列表，避免请求返回前短暂显示上一个工作台的行
  rows.value = []
  selectedKey.value = ''
  detailRow.value = null
  detailData.value = null
  detailNotice.value = ''
  void load()
})

void load()
onBeforeUnmount(() => {
  requestSeq += 1
  detailSeq += 1
})

const emptyText = computed(() => {
  if (activeTabKey.value === 'todo') return '当前没有待处理的申请'
  if (activeTabKey.value === 'done') return '还没有处理过审批'
  return '还没有发起过申请'
})

/* ------------------------------ 详情 ------------------------------ */

/** 当前选中的列表行（右栏展示对象） */
const selectedKey = ref('')
const detailRow = ref<Row | null>(null)
const detailData = ref<ApprovalDetail | null>(null)
const detailLoading = ref(false)
const detailNotice = ref('')
let detailSeq = 0

/**
 * 「我的待办」深链过来的 Flowable 任务 ID（`?task=`）。
 * 只在用户还没手动选过之前生效，命中一次后即清空，避免翻页时反复覆盖用户的选择。
 */
const pendingTaskId = ref(typeof route.query.task === 'string' ? route.query.task : '')

/**
 * 列表刷新后同步选中项：
 * 选中项仍在当前页就保留（并替换成最新的一行数据）；
 * 其次是深链指定的任务；都没有才自动选中第一行。
 * 详情数据不本地改写，始终以 `loadDetail` 的返回值呈现。
 */
function syncSelection() {
  const list = rows.value
  if (!list.length) {
    selectedKey.value = ''
    detailRow.value = null
    detailData.value = null
    detailNotice.value = ''
    return
  }
  const match = list.find((row) => rowKeyOf(row) === selectedKey.value)
  if (match) {
    detailRow.value = match
    return
  }
  if (pendingTaskId.value) {
    const wanted = list.find((row) => row.taskId === pendingTaskId.value)
    if (wanted) {
      pendingTaskId.value = ''
      selectRow(wanted)
      return
    }
  }
  selectRow(list[0])
}

/** 用户手动选择某行：清掉深链标记，之后不再自动跳到那条任务 */
function onRowSelect(row: Row) {
  pendingTaskId.value = ''
  selectRow(row)
}

/**
 * 按业务取详情并归一到同一种形状。
 *
 * 七个来源的详情端点与返回结构各不相同（请看契约），一律在这里分派；
 * 用 if/else 而不是层层嵌套三元 —— 七个分支的嵌套三元已经读不动了。
 */
async function fetchApprovalDetail(row: Pick<Row, 'business' | 'applicationId'>): Promise<ApprovalDetail> {
  if (row.business === 'leave') return normalizeLeaveDetail(await getLeaveDetail(row.applicationId))
  if (row.business === 'business-trip') return normalizeTripDetail(await getBusinessTripDetail(row.applicationId))
  if (row.business === 'travel-expense') return normalizeExpenseDetail(await getTravelExpenseDetail(row.applicationId))
  if (row.business === 'expense') return normalizeGeneralExpenseDetail(await getExpenseDetail(row.applicationId))
  return normalizeStaffDetail(await getStaffApplicationDetail(row.business, row.applicationId))
}

async function loadDetail(row: Pick<Row, 'business' | 'applicationId'>) {
  const seq = ++detailSeq
  detailLoading.value = true
  detailNotice.value = ''
  detailData.value = null
  try {
    // 各业务的详情接口与返回结构都不同，在这里按业务分派并归一到同一种形状
    const data = await fetchApprovalDetail(row)
    if (seq !== detailSeq) return
    detailData.value = data
  } catch (error) {
    if (seq !== detailSeq) return
    const info = classifyBusinessError(row.business, error)
    /*
     * 七个来源的详情接口现在都已实现，所以这里的 unavailable 通常是「单据不存在 / 不可见」——
     * 直接回显分类器给出的原因，不要笼统说成「详情接口尚未接通」，
     * 那会把「单据不存在」误导成「功能还没上线」。退回展示列表已有字段这一点不变。
     */
    detailNotice.value = `${info.title}：${info.detail}`
  } finally {
    if (seq === detailSeq) detailLoading.value = false
  }
}

function selectRow(row: Row) {
  selectedKey.value = rowKeyOf(row)
  detailRow.value = row
  void loadDetail(row)
}

function reloadDetail() {
  if (detailRow.value) void loadDetail(detailRow.value)
}

/** 可执行动作**只以服务端返回为准**：优先详情，其次列表行自带（只有请假的列表会带） */
const allowedActions = computed<string[]>(() => {
  if (detailData.value) return detailData.value.allowedActions ?? []
  return detailRow.value?.allowedActions ?? []
})

const canApprove = computed(() => allowedActions.value.includes('APPROVE'))
const canReject = computed(() => allowedActions.value.includes('REJECT'))
const canWithdraw = computed(() => allowedActions.value.includes('WITHDRAW'))

/** 办理用 taskId：详情里的当前任务优先，其次待办行自带的 taskId */
const actionTaskId = computed(() => {
  return detailData.value?.currentTaskId ?? detailRow.value?.taskId ?? ''
})

/* ------------------------------ 动作 ------------------------------ */

const actionOpen = ref(false)
const actionKind = ref<ApprovalActionKind>('APPROVE')
const actionSubmitting = ref(false)

const actionSubject = computed(() => {
  const row = detailRow.value
  if (!row) return ''
  // 转正/离职没有时段，描述句交给归一化层按业务生成，页面不再自己拼「开始 ~ 结束（时长）」
  return approvalRowSubject(row)
})

function startAction(kind: ApprovalActionKind) {
  actionKind.value = kind
  actionOpen.value = true
}

/**
 * 动作/来源失败时的分类器：人事三类有自己的错误码（时段重叠、同类申请已存在、
 * 任务已办理、单据状态已变化），必须用它们自己的分类器，否则会落到请假的兜底文案上。
 *
 * 两个分类器的 `scope` 联合不完全相同（人事多了 `network`），这里**显式映射**而不是用 `as` 压掉：
 * 网络失败对页面而言等同于服务端异常，交给统一的 error 分支处理。
 */
function classifyBusinessError(business: ApprovalBusiness, error: unknown): LeaveErrorInfo {
  if (business === 'expense') {
    // 普通费用报销的分类器（注意与差旅报销的 `classifyTravelError` 是两套）
    const info = classifyExpenseError(error)
    const scope: LeaveErrorInfo['scope'] = info.scope === 'network' ? 'server' : info.scope
    return { scope, title: info.title, detail: info.detail, keepRequestId: false }
  }
  if (!isStaffBusiness(business)) return classifyLeaveError(error)
  const info = classifyStaffError(error)
  const scope: LeaveErrorInfo['scope'] = info.scope === 'network' ? 'server' : info.scope
  return {
    scope,
    title: info.title,
    detail: info.detail,
    // 两个分类器的字段键不同，这里不把人事的字段级原因混进请假类型里
    keepRequestId: false,
  }
}

/** 同意 / 驳回仍走各业务自己的 `complete`（契约：四个扩展动作不得放进 complete） */
async function submitDecision(business: ApprovalBusiness, taskId: string, comment: string): Promise<void> {
  const body = buildCompleteRequest(actionKind.value, comment)
  if (business === 'leave') await completeApprovalTask(taskId, body)
  else if (business === 'business-trip') await completeBusinessTripTask(taskId, body)
  else if (business === 'travel-expense') await completeTravelExpenseTask(taskId, body)
  else if (business === 'expense') await completeExpenseTask(taskId, body)
  else await completeStaffTask(business, taskId, body)
}

async function onActionSubmit(comment: string) {
  const row = detailRow.value
  const taskId = actionTaskId.value
  if (!row) return
  if (!taskId) {
    message.error('缺少任务标识，无法提交审批')
    return
  }
  actionSubmitting.value = true
  try {
    // 各业务的办理端点不同，按业务分派；请求体口径一致（驳回必填、同意选填）
    await submitDecision(row.business, taskId, comment)
    actionOpen.value = false
    message.success(`${approvalActionLabel(actionKind.value)}已提交`)
    await refreshAll()
  } catch (error) {
    const info = classifyBusinessError(row.business, error)
    if (info.scope === 'unavailable') {
      message.warning('审批接口尚未接通，本次操作未提交')
    } else if (info.scope === 'permission') {
      message.error(info.detail)
    } else {
      // 状态竞争（任务已被处理 / 申请状态已变）：提示并刷新，不自行推断最终状态
      message.error(`${info.title}：${info.detail}`)
      actionOpen.value = false
      await refreshAll()
    }
  } finally {
    actionSubmitting.value = false
  }
}

/* --------------------- 通用审批扩展动作（转办/加签/回退） --------------------- */

const operationOpen = ref(false)
const operationKind = ref<OperationKind>('TRANSFER')
const operationSubmitting = ref(false)

/** 四个动作的可用性**只**看服务端 allowedActions（额度与节点约束都在服务端） */
const canTransfer = computed(() => allowedActions.value.includes('TRANSFER'))
const canAddSignBefore = computed(() => allowedActions.value.includes('ADD_SIGN_BEFORE'))
const canAddSignAfter = computed(() => allowedActions.value.includes('ADD_SIGN_AFTER'))
const canReturnPrevious = computed(() => allowedActions.value.includes('RETURN_PREVIOUS'))

/** 弹窗需要业务类型；未选中时给一个占位值（弹窗此时也不会打开） */
const operationBusinessType = computed<OperationBusinessType>(
  () => detailRow.value?.business ?? APPROVAL_BUSINESS_ORDER[0],
)

function startOperation(kind: OperationKind) {
  operationKind.value = kind
  operationOpen.value = true
}

async function onOperationSubmit(payload: {
  kind: OperationKind
  targetEmployeeId?: string
  comment: string
}) {
  const row = detailRow.value
  const taskId = actionTaskId.value
  if (!row) return
  if (!taskId) {
    message.error('缺少任务标识，无法执行该操作')
    return
  }
  // 意见必填（契约：三个动作的意见都必填、≤500 码点）；弹窗也校验，这里再兜一道
  const commentError = validateOperationComment(payload.comment)
  if (commentError) {
    message.error(commentError)
    return
  }
  if (payload.kind !== 'RETURN_PREVIOUS' && !payload.targetEmployeeId) {
    message.error('请先选择目标人员')
    return
  }
  operationSubmitting.value = true
  try {
    const comment = payload.comment.trim()
    const business = row.business
    if (payload.kind === 'TRANSFER') {
      await transferTask(business, taskId, { targetEmployeeId: payload.targetEmployeeId ?? '', comment })
    } else if (payload.kind === 'RETURN_PREVIOUS') {
      await returnPreviousTask(business, taskId, { comment })
    } else {
      // 加签位置由动作决定（前加签 BEFORE / 后加签 AFTER）；取不到就不发请求，避免发一个位置错误的请求
      const position = positionOf(payload.kind)
      if (!position) {
        message.error('无法确定加签位置，请重新打开操作面板')
        return
      }
      await addSignTask(business, taskId, {
        targetEmployeeId: payload.targetEmployeeId ?? '',
        position,
        comment,
      })
    }
    operationOpen.value = false
    message.success(`${operationLabel(payload.kind)}已提交`)
    // 契约：每个操作都会替换成新的 taskId，必须重新读取列表与详情，旧 taskId 不能再使用
    await refreshAll()
  } catch (error) {
    const info = classifyOperationError(error)
    if (info.scope === 'permission') {
      message.error(info.detail)
    } else if (info.scope === 'field' || info.scope === 'form') {
      // 填写类问题（意见为空/超长、目标人不合规）：**不关闭弹窗**，让用户改完直接重提
      message.error(`${info.title}：${info.detail}`)
    } else {
      // 任务已被处理 / 单据状态已变 / 目标人不可用 / 结果未知：关闭并重读，避免用旧 taskId 继续操作
      message.error(`${info.title}：${info.detail}`)
      operationOpen.value = false
      await refreshAll()
    }
  } finally {
    operationSubmitting.value = false
  }
}

function onWithdraw() {
  const row = detailRow.value
  if (!row) return
  Modal.confirm({
    title: '确认撤回这笔申请？',
    content: '撤回后流程会结束，当前审批人的待办将不再需要处理；如需继续办理，需要重新提交申请。',
    okText: '确认撤回',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        if (row.business === 'leave') await withdrawLeaveApplication(row.applicationId)
        else if (row.business === 'business-trip') await withdrawBusinessTrip(row.applicationId)
        else if (row.business === 'travel-expense') await withdrawTravelExpense(row.applicationId)
        else if (row.business === 'expense') await withdrawExpenseApplication(row.applicationId)
        else await withdrawStaffApplication(row.business, row.applicationId)
        message.success('申请已撤回')
        // 撤回成功后同样要重读**列表与详情**：右栏的流程节点与 allowedActions 都已过期
        await refreshAll()
      } catch (error) {
        const info = classifyBusinessError(row.business, error)
        if (info.scope === 'unavailable') message.warning('撤回接口尚未接通，本次操作未提交')
        else message.error(`${info.title}：${info.detail}`)
        // 无论成功与否都重新读取，避免界面停留在过期状态
        await refreshAll()
      }
    },
  })
}
</script>

<template>
  <div class="oa-approval">
    <a-card class="oa-approval__panel" :bordered="false">
      <a-tabs :active-key="activeTabKey" @change="onTabChange">
        <a-tab-pane v-for="tab in tabs" :key="tab.key" :tab="tab.label" />
        <template #rightExtra>
          <div class="oa-approval__extra">
            <span class="oa-approval__count">共 {{ pagination.total ?? 0 }} 条</span>
            <a-button
              type="text"
              size="small"
              :loading="loading"
              aria-label="刷新列表与详情"
              @click="refreshAll"
            >
              <template #icon><ReloadOutlined /></template>
            </a-button>
            <a-button type="primary" @click="router.push('/apply')">
              + {{ approvalWorkbenchLabels.create }}
            </a-button>
          </div>
        </template>
      </a-tabs>

      <!-- 接口未接通（真实 404 驱动）：三类业务**全部**失败时才整页替换 -->
      <a-result
        v-if="apiUnavailable"
        status="warning"
        title="接口尚未接通"
        sub-title="请假、出差、差旅报销、费用报销与人事（加班/转正/离职）的查询接口都没有返回数据，本页暂时没有可展示的真实内容。"
      >
        <template #extra><a-button type="primary" @click="load">重试</a-button></template>
      </a-result>

      <!-- 无权限 -->
      <a-result v-else-if="permissionDenied" status="403" title="没有权限查看" sub-title="当前账号无权查看该列表内容。">
        <template #extra><a-button @click="load">重试</a-button></template>
      </a-result>

      <!-- 其他错误 -->
      <a-result v-else-if="errorInfo" status="error" :title="errorInfo.title" :sub-title="errorInfo.detail">
        <template #extra><a-button type="primary" @click="load">重试</a-button></template>
      </a-result>

      <!-- 左列表 + 右详情 -->
      <div v-else class="oa-approval__split">
        <div class="oa-approval__list">
          <!--
            只有**部分**业务取数失败时才出现（例如差旅报销的审批端点尚未部署）：
            能拿到真实数据的业务照常展示，失败的那类在这里如实标注，不假装它有数据。
          -->
          <a-alert
            v-if="sourceNotices.length"
            class="oa-approval__list-notice"
            type="warning"
            show-icon
            message="部分业务的内容不可用"
            :description="sourceNotices.join('；')"
          />
          <a-spin :spinning="loading">
            <div v-if="loading && !rows.length" class="oa-approval__list-state">
              <a-skeleton active :paragraph="{ rows: 4 }" />
            </div>
            <div v-else-if="!rows.length" class="oa-approval__list-state">
              <a-empty :description="emptyText" />
            </div>
            <div v-else class="oa-approval__cards">
              <LeaveTaskCard
                v-for="row in rows"
                :key="rowKeyOf(row)"
                :row="row"
                :active="rowKeyOf(row) === selectedKey"
                @select="onRowSelect(row)"
              />
            </div>
          </a-spin>

          <div v-if="(pagination.total ?? 0) > 0" class="oa-approval__pager">
            <a-pagination
              v-bind="oaPaginationDefaults"
              size="small"
              :show-size-changer="false"
              :current="pagination.current"
              :page-size="pagination.pageSize"
              :total="pagination.total"
              @change="onPageChange"
            />
          </div>
        </div>

        <LeaveDetailPane
          :row="detailRow"
          :detail="detailData"
          :loading="detailLoading"
          :initial-loading="loading && !rows.length"
          :notice="detailNotice"
          :can-approve="canApprove"
          :can-reject="canReject"
          :can-withdraw="canWithdraw"
          :can-transfer="canTransfer"
          :can-add-sign-before="canAddSignBefore"
          :can-add-sign-after="canAddSignAfter"
          :can-return-previous="canReturnPrevious"
          @approve="startAction('APPROVE')"
          @reject="startAction('REJECT')"
          @withdraw="onWithdraw"
          @refresh="reloadDetail"
          @transfer="startOperation('TRANSFER')"
          @add-sign-before="startOperation('ADD_SIGN_BEFORE')"
          @add-sign-after="startOperation('ADD_SIGN_AFTER')"
          @return-previous="startOperation('RETURN_PREVIOUS')"
        />
      </div>
    </a-card>

    <LeaveActionModal
      v-model:open="actionOpen"
      :action="actionKind"
      :submitting="actionSubmitting"
      :subject="actionSubject"
      @submit="onActionSubmit"
    />

    <!-- 转办 / 前加签 / 后加签 / 回退：独立端点，不复用 complete（契约明令） -->
    <ApprovalOperationModal
      v-model:open="operationOpen"
      :kind="operationKind"
      :business-type="operationBusinessType"
      :task-id="actionTaskId"
      :subject="actionSubject"
      :submitting="operationSubmitting"
      @submit="onOperationSubmit"
    />
  </div>
</template>

<style scoped>
.oa-approval {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--oa-space);
  min-height: 0;
}
/* 面板铺满内容区：卡片自身与它的 body 都要参与 flex，高度才能传给下面的两栏 */
.oa-approval__panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-approval__panel :deep(.ant-card-body) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding-top: var(--oa-space);
}
.oa-approval__panel :deep(.ant-tabs-nav) {
  margin-bottom: var(--oa-space);
}
.oa-approval__extra {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
}
.oa-approval__count {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

/* 两栏容器：高度跟随视口，左右各自滚动（排版稿的两栏结构） */
.oa-approval__split {
  display: flex;
  /* 高度由外层 flex 决定（不再写 calc(100vh - 330px) 这种按旧排版调的魔数：
     顶部卡片删除后那个数就不再成立），两栏各自滚动 */
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius);
}

/* 左栏宽度对齐排版稿 v2：520 → 380px 固定宽，右栏获得剩余全部宽度 */
.oa-approval__list {
  display: flex;
  flex: none;
  flex-direction: column;
  width: 380px;
  min-height: 0;
  background: var(--oa-bg-muted);
  border-right: 1px solid var(--oa-border-light);
}

.oa-approval__list :deep(.ant-spin-nested-loading),
.oa-approval__list :deep(.ant-spin-container) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.oa-approval__cards {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--oa-space-sm);
  min-height: 0;
  padding: var(--oa-space-sm) var(--oa-space-md) var(--oa-space);
  overflow-y: auto;
}

.oa-approval__list-state {
  padding: var(--oa-space-xl) var(--oa-space);
}

/* 「部分业务不可用」提示条：只在有业务取数失败时出现，正常状态下不影响两栏排版 */
.oa-approval__list-notice {
  margin: var(--oa-space-sm) var(--oa-space-md) 0;
}

.oa-approval__pager {
  display: flex;
  flex: none;
  justify-content: center;
  padding: var(--oa-space-sm) var(--oa-space-md);
  background: var(--oa-bg-container);
  border-top: 1px solid var(--oa-border-light);
}

/* 窄屏（≤1280）再收一档，优先保证右栏「审批信息 / 审批流程」两张卡可读 */
@media (max-width: 1280px) {
  .oa-approval__list {
    width: 340px;
  }
}
</style>
