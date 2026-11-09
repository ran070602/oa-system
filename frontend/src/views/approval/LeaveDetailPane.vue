<script setup lang="ts">
/**
 * 审批中心右栏：申请详情 + 审批流程 + 可执行操作。
 *
 * 只负责展示与把用户意图抛给页面（`approve` / `reject` / `withdraw` / `refresh`），
 * 不发请求、不判断业务规则：按钮显隐一律以页面传入的 `can*` 为准（源头是服务端 `allowedActions`）。
 */
import { computed } from 'vue'
import type { LeaveDetail, LeaveSummary } from '../../types/leave'
import { FLOW_ENDED_LABEL, approvalActionLabel, formatDuration, leaveTypeLabel, wireToDisplay } from '../../utils/leave'
import { leaveV1StatusOf } from '../../theme'
import LeaveProcessTimeline from './LeaveProcessTimeline.vue'

type DetailRow = LeaveSummary & {
  action?: 'APPROVE' | 'REJECT'
  handledAt?: string
}

const props = defineProps<{
  /** 列表选中的行；未选中时为 null */
  row: DetailRow | null
  /** 详情接口结果；接口未接通时为 null */
  detail: LeaveDetail | null
  /** 详情加载中 */
  loading: boolean
  /** 列表首次加载中且还没有选中行 —— 右栏给骨架屏而不是空态，避免「加载中」被读成「没有数据」 */
  initialLoading: boolean
  /** 详情不可用时的说明（接口未接通 / 请求失败） */
  notice: string
  canApprove: boolean
  canReject: boolean
  canWithdraw: boolean
}>()

const emit = defineEmits<{
  approve: []
  reject: []
  withdraw: []
  refresh: []
}>()

const statusMeta = computed(() => (props.row ? leaveV1StatusOf(props.row.status) : null))

const currentNode = computed(() => props.detail?.currentNode ?? props.row?.currentNode ?? null)

const currentNodeText = computed(() => {
  const node = currentNode.value
  if (!node) return FLOW_ENDED_LABEL
  return node.assigneeName ? `${node.nodeName} · ${node.assigneeName}` : node.nodeName
})

const isHandled = computed(() => Boolean(props.row?.handledAt))

/** 我的办理结果文案；缺 `action` 时不臆造结论，用占位符 */
const handledLabel = computed(() => (props.row?.action ? approvalActionLabel(props.row.action) : '—'))

const reason = computed(() => props.detail?.application.reason ?? props.row?.reason ?? '')

const history = computed(() => props.detail?.history ?? [])

const hasActions = computed(() => props.canApprove || props.canReject || props.canWithdraw)

const actionHint = computed(() =>
  props.detail
    ? '当前没有可执行的操作（服务端未返回可执行动作）。'
    : '当前没有可执行的操作（详情接口尚未接通）。',
)

/** 底栏左侧说明：与排版稿一致，按当前单据状态给一句人话提示 */
const footHint = computed(() => {
  if (!props.row) return '选中左侧申请后可在此办理'
  if (isHandled.value) return '已办记录为只读留痕，不能重复办理'
  if (props.canWithdraw) return '流程结束前可以撤回申请'
  if (!hasActions.value) return actionHint.value
  return ''
})
</script>

<template>
  <section class="oa-detail" data-testid="approval-detail">
    <header class="oa-detail__head">
      <template v-if="row">
        <span class="oa-detail__no">申请编号 <b>{{ row.applicationId }}</b></span>
        <a-tag v-if="statusMeta" class="oa-detail__status" :color="statusMeta.color">{{ statusMeta.label }}</a-tag>
      </template>
      <span v-else class="oa-detail__no">申请详情</span>
      <a-button
        class="oa-detail__refresh"
        type="text"
        size="small"
        aria-label="刷新详情"
        :disabled="!row"
        @click="emit('refresh')"
      >
        <template #icon><ReloadOutlined /></template>
      </a-button>
    </header>

    <div class="oa-detail__body">
      <a-skeleton v-if="!row && initialLoading" active :paragraph="{ rows: 5 }" />
      <a-empty v-else-if="!row" description="请选择左侧的申请查看详情" />

      <a-spin v-else :spinning="loading">
        <a-alert
          v-if="notice"
          class="oa-detail__notice"
          type="warning"
          show-icon
          message="部分信息不可用"
          :description="notice"
        />

        <a-descriptions class="oa-detail__fields" :column="2" layout="vertical" size="small" :colon="false">
          <a-descriptions-item label="假别">{{ leaveTypeLabel(row.leaveType) }}</a-descriptions-item>
          <a-descriptions-item label="时长">{{ formatDuration(row.durationHours) }}</a-descriptions-item>
          <a-descriptions-item label="开始时间">{{ wireToDisplay(row.startTime) }}</a-descriptions-item>
          <a-descriptions-item label="结束时间">{{ wireToDisplay(row.endTime) }}</a-descriptions-item>
          <a-descriptions-item label="申请人">{{ row.applicantName }}</a-descriptions-item>
          <a-descriptions-item label="部门">{{ row.departmentName }}</a-descriptions-item>
          <a-descriptions-item label="提交时间">{{ wireToDisplay(row.submittedAt) }}</a-descriptions-item>
          <a-descriptions-item label="申请状态">
            <a-tag v-if="statusMeta" :color="statusMeta.color">{{ statusMeta.label }}</a-tag>
          </a-descriptions-item>
          <a-descriptions-item v-if="row.taskId" label="任务编号">{{ row.taskId }}</a-descriptions-item>
          <a-descriptions-item v-if="isHandled" label="我的办理">
            <a-tag :color="row.action === 'APPROVE' ? 'success' : 'error'">
              {{ handledLabel }}
            </a-tag>
            <span class="oa-detail__handled-at">{{ wireToDisplay(row.handledAt ?? '') }}</span>
          </a-descriptions-item>
          <a-descriptions-item v-else label="当前节点">{{ currentNodeText }}</a-descriptions-item>
        </a-descriptions>

        <a-divider class="oa-detail__divider" orientation="left" :orientation-margin="0">请假事由</a-divider>
        <p class="oa-detail__reason">{{ reason || '未填写' }}</p>

        <a-divider class="oa-detail__divider" orientation="left" :orientation-margin="0">
          审批流程
          <a-tag v-if="!detail" color="warning" class="oa-detail__tag">接口未接通</a-tag>
        </a-divider>
        <LeaveProcessTimeline
          v-if="detail"
          :history="history"
          :current-node="currentNode"
          :status="row.status"
        />
        <a-empty v-else description="详情接口尚未接通，暂不展示历史" />
      </a-spin>
    </div>

    <footer class="oa-detail__foot">
      <span class="oa-detail__foot-hint">{{ footHint }}</span>
      <a-space v-if="row && hasActions">
        <a-button v-if="canApprove" type="primary" @click="emit('approve')">同意</a-button>
        <a-button v-if="canReject" danger @click="emit('reject')">驳回</a-button>
        <a-button v-if="canWithdraw" danger @click="emit('withdraw')">撤回申请</a-button>
      </a-space>
    </footer>
  </section>
</template>

<style scoped>
.oa-detail {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.oa-detail__head {
  display: flex;
  flex: none;
  align-items: center;
  gap: var(--oa-space-sm);
  padding: var(--oa-space-md) var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-detail__no {
  font-size: var(--oa-font-small);
  color: var(--oa-text-tertiary);
}

.oa-detail__no b {
  font-size: var(--oa-font-body);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-detail__status {
  margin-inline-end: 0;
}

.oa-detail__refresh {
  margin-left: auto;
}

.oa-detail__body {
  flex: 1;
  min-height: 0;
  padding: var(--oa-space) var(--oa-space-lg) var(--oa-space-md);
  overflow-y: auto;
}

.oa-detail__notice {
  margin-bottom: var(--oa-space);
}

/* 字段标签在上、值在下（排版稿的字段块），列间距交给 Descriptions 的 column=2 */
.oa-detail__fields :deep(.ant-descriptions-item-label) {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-detail__fields :deep(.ant-descriptions-item-content) {
  font-size: var(--oa-font-body);
  font-weight: 500;
  color: var(--oa-text-strong);
}

.oa-detail__handled-at {
  margin-left: var(--oa-space-sm);
  font-size: var(--oa-font-small);
  font-weight: 400;
  color: var(--oa-text-tertiary);
}

.oa-detail__divider {
  margin: var(--oa-space) 0 var(--oa-space-md);
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-detail__tag {
  margin-left: var(--oa-space-sm);
}

.oa-detail__reason {
  margin: 0;
  color: var(--oa-text);
  white-space: pre-wrap;
  word-break: break-word;
}

.oa-detail__foot {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space-sm);
  min-height: 56px;
  padding: var(--oa-space-md) var(--oa-space-lg);
  border-top: 1px solid var(--oa-border-light);
}

.oa-detail__foot-hint {
  min-width: 0;
  font-size: var(--oa-font-small);
  color: var(--oa-text-secondary);
}
</style>
