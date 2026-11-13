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
 * - 流程结束前申请人可撤回，**包括等待二级审批期间**；撤回成功后当前待办应结束；
 * - 操作按钮**只以服务端实时返回的 `allowedActions` 为准**，前端不按状态推断；
 * - 办理或撤回成功后**重新读取**列表与详情；遇到状态竞争提示并刷新，不自行推断最终状态；
 * - 已办同时展示**本人的办理结果**与**申请最终状态**（两个字段分开）。
 */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Modal, message } from 'ant-design-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import OaPageHero from '../../components/OaPageHero.vue'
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
import type { LeaveDetail, LeaveDoneItem, LeaveSummary, LeaveTodoItem } from '../../types/leave'
import {
  approvalActionLabel,
  buildCompleteRequest,
  classifyLeaveError,
  formatDuration,
  leaveTypeLabel,
  wireToDisplay,
} from '../../utils/leave'
import type { ApprovalActionKind, LeaveErrorInfo } from '../../utils/leave'
import { approvalWorkbenchLabels, oaPaginationDefaults } from '../../theme'

defineOptions({ name: 'ApprovalCenterView' })

const route = useRoute()
const router = useRouter()

type TabKey = 'todo' | 'mine' | 'done'
type Row = LeaveSummary | LeaveTodoItem | LeaveDoneItem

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

const rowKeyOf = (row: Row) => {
  if (activeTabKey.value === 'todo') return (row as LeaveTodoItem).taskId ?? row.applicationId
  if (activeTabKey.value === 'done') return `${row.applicationId}:${(row as LeaveDoneItem).taskId}`
  return row.applicationId
}

async function load() {
  const seq = ++requestSeq
  loading.value = true
  errorInfo.value = null
  permissionDenied.value = false
  apiUnavailable.value = false
  try {
    const pageSize = pagination.pageSize ?? 10
    const query = { page: pagination.current ?? 1, size: pageSize }
    const result =
      activeTabKey.value === 'todo'
        ? await getMyTodoTasks(query)
        : activeTabKey.value === 'done'
          ? await getMyDoneTasks(query)
          : await getMyLeaveApplications(query)
    if (seq !== requestSeq) return
    rows.value = result.records ?? []
    pagination.total = result.total ?? 0

    // 办完/撤回最后一页的最后一条后，当前页会变空但总数仍 > 0：回退到最后一个有数据的页
    const totalPages = Math.max(1, Math.ceil((pagination.total ?? 0) / pageSize))
    if (!rows.value.length && (pagination.current ?? 1) > totalPages) {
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
  if (detailRow.value) await loadDetail(detailRow.value.applicationId)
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
  return '还没有发起过请假申请'
})

/* ------------------------------ 详情 ------------------------------ */

/** 当前选中的列表行（右栏展示对象） */
const selectedKey = ref('')
const detailRow = ref<Row | null>(null)
const detailData = ref<LeaveDetail | null>(null)
const detailLoading = ref(false)
const detailNotice = ref('')
let detailSeq = 0

/**
 * 列表刷新后同步选中项：
 * 选中项仍在当前页就保留（并替换成最新的一行数据），否则自动选中第一行。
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
  selectRow(list[0])
}

async function loadDetail(applicationId: string) {
  const seq = ++detailSeq
  detailLoading.value = true
  detailNotice.value = ''
  detailData.value = null
  try {
    const data = await getLeaveDetail(applicationId)
    if (seq !== detailSeq) return
    detailData.value = data
  } catch (error) {
    if (seq !== detailSeq) return
    const info = classifyLeaveError(error)
    // 接口未实现（404）时如实说明，并退回展示列表已有字段 —— 不伪造历史与可执行动作
    detailNotice.value =
      info.scope === 'unavailable'
        ? '详情接口尚未接通：下方仅展示列表已返回的字段，审批历史与可执行动作不可用。'
        : `${info.title}：${info.detail}`
  } finally {
    if (seq === detailSeq) detailLoading.value = false
  }
}

function selectRow(row: Row) {
  selectedKey.value = rowKeyOf(row)
  detailRow.value = row
  void loadDetail(row.applicationId)
}

function reloadDetail() {
  if (detailRow.value) void loadDetail(detailRow.value.applicationId)
}

/** 可执行动作**只以服务端返回为准**：优先详情，其次列表行 */
const allowedActions = computed<string[]>(() => {
  if (detailData.value) return detailData.value.allowedActions ?? []
  return detailRow.value?.allowedActions ?? []
})

const canApprove = computed(() => allowedActions.value.includes('APPROVE'))
const canReject = computed(() => allowedActions.value.includes('REJECT'))
const canWithdraw = computed(() => allowedActions.value.includes('WITHDRAW'))

/** 办理用 taskId：详情里的当前任务优先，其次待办行自带的 taskId */
const actionTaskId = computed(() => {
  return detailData.value?.currentTask?.taskId ?? (detailRow.value as LeaveTodoItem | null)?.taskId ?? ''
})

/* ------------------------------ 动作 ------------------------------ */

const actionOpen = ref(false)
const actionKind = ref<ApprovalActionKind>('APPROVE')
const actionSubmitting = ref(false)

const actionSubject = computed(() => {
  const row = detailRow.value
  if (!row) return ''
  return `${row.applicantName} · ${leaveTypeLabel(row.leaveType)} · ${wireToDisplay(row.startTime)} ~ ${wireToDisplay(row.endTime)}（${formatDuration(row.durationHours)}）`
})

function startAction(kind: ApprovalActionKind) {
  actionKind.value = kind
  actionOpen.value = true
}

async function onActionSubmit(comment: string) {
  const taskId = actionTaskId.value
  if (!taskId) {
    message.error('缺少任务标识，无法提交审批')
    return
  }
  actionSubmitting.value = true
  try {
    await completeApprovalTask(taskId, buildCompleteRequest(actionKind.value, comment))
    actionOpen.value = false
    message.success(`${approvalActionLabel(actionKind.value)}已提交`)
    await refreshAll()
  } catch (error) {
    const info = classifyLeaveError(error)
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

function onWithdraw() {
  const row = detailRow.value
  if (!row) return
  Modal.confirm({
    title: '确认撤回这笔申请？',
    content: '撤回后流程会结束，当前审批人的待办将不再需要处理；如需继续请假，需要重新提交申请。',
    okText: '确认撤回',
    okType: 'danger',
    cancelText: '取消',
    async onOk() {
      try {
        await withdrawLeaveApplication(row.applicationId)
        message.success('申请已撤回')
        // 撤回成功后同样要重读**列表与详情**：右栏的流程节点与 allowedActions 都已过期
        await refreshAll()
      } catch (error) {
        const info = classifyLeaveError(error)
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
    <OaPageHero title="审批中心" subtitle="处理审批、查询本人申请与历史记录">
      <template #actions>
        <a-button @click="router.push('/approvals/business-trips')">出差审批</a-button>
        <a-button type="primary" @click="router.push('/apply')">
          + {{ approvalWorkbenchLabels.create }}
        </a-button>
      </template>
    </OaPageHero>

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
          </div>
        </template>
      </a-tabs>

      <!-- 接口未接通（真实 404 驱动） -->
      <a-result
        v-if="apiUnavailable"
        status="warning"
        :title="activeTabKey === 'done' ? '已办接口尚未接通' : '请假接口尚未接通'"
        :sub-title="
          activeTabKey === 'done'
            ? '后端还没有提供「我已审批」的查询接口，本页暂时没有可展示的真实数据。'
            : '后端还没有提供请假的查询接口，本页暂时没有可展示的真实数据。'
        "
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
                @select="selectRow(row)"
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
          @approve="startAction('APPROVE')"
          @reject="startAction('REJECT')"
          @withdraw="onWithdraw"
          @refresh="reloadDetail"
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
  </div>
</template>

<style scoped>
.oa-approval {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
.oa-approval__panel {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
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
  height: calc(100vh - 330px);
  min-height: 520px;
  overflow: hidden;
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius);
}

/* 左栏宽度对齐排版稿的两栏比例（38%），并给出上下限避免超宽屏过宽、窄屏过窄 */
.oa-approval__list {
  display: flex;
  flex: none;
  flex-direction: column;
  width: 38%;
  min-width: 340px;
  max-width: 520px;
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
  padding: var(--oa-space-md);
  overflow-y: auto;
}

.oa-approval__list-state {
  padding: var(--oa-space-xl) var(--oa-space);
}

.oa-approval__pager {
  display: flex;
  flex: none;
  justify-content: center;
  padding: var(--oa-space-sm) var(--oa-space-md);
  background: var(--oa-bg-container);
  border-top: 1px solid var(--oa-border-light);
}

/* 窄屏（1024–1440）优先保证右栏字段可读 */
@media (max-width: 1440px) {
  .oa-approval__list {
    width: 34%;
    min-width: 320px;
  }
}
</style>
