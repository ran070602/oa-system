<script setup lang="ts">
/**
 * 审批中心右栏：申请详情 + 审批流程 + 可执行操作。
 *
 * 只负责展示与把用户意图抛给页面（`approve` / `reject` / `withdraw` / `refresh`），
 * 不发请求、不判断业务规则：按钮显隐一律以页面传入的 `can*` 为准（源头是服务端 `allowedActions`）。
 *
 * 排版稿 v2 的版面（**只改排版，数据与接口调用不变**）：
 * - 拆成两张卡：**「审批信息」**（申请人概览 + 字段网格 + 事由）与**「审批流程」**（独立成卡，排在下方）；
 * - 申请人概览承载头像 / 姓名 / 部门与右侧的申请编号、提交时间，避免头部再单独占一行；
 * - 字段网格继续用 `a-descriptions`（规范要求「能用 a-descriptions 表达的场景不要自己写」，
 *   同时详情页的字段值定位依赖 `.ant-descriptions-item-content`）；
 * - 「审批流程」卡头部右侧给出**进度摘要**，只写能确证的量（history 已发生的节点数 + 当前节点），
 *   不写「已完成 N / M」这种分母 —— 契约没有节点总数字段，当前节点之后还剩几个节点无法推断。
 */
import { computed } from 'vue'
import type { ApprovalDetail, ApprovalNode, ApprovalRow } from '../../utils/approval-merge'
import { FLOW_ENDED_LABEL, formatDuration, handledActionTagColor, historyActionLabel, wireToDisplay } from '../../utils/leave'
import { leaveV1StatusOf } from '../../theme'
import LeaveProcessTimeline from './LeaveProcessTimeline.vue'

const props = defineProps<{
  /** 列表选中的行（已归一化）；未选中时为 null */
  row: ApprovalRow | null
  /** 详情接口结果（已归一化）；接口未接通时为 null */
  detail: ApprovalDetail | null
  /** 详情加载中 */
  loading: boolean
  /** 列表首次加载中且还没有选中行 —— 右栏给骨架屏而不是空态，避免「加载中」被读成「没有数据」 */
  initialLoading: boolean
  /** 详情不可用时的说明（接口未接通 / 请求失败） */
  notice: string
  canApprove: boolean
  canReject: boolean
  canWithdraw: boolean
  /** 通用审批扩展动作（2026-11-24）：同样只以服务端 allowedActions 为准 */
  canTransfer: boolean
  canAddSignBefore: boolean
  canAddSignAfter: boolean
  canReturnPrevious: boolean
}>()

const emit = defineEmits<{
  approve: []
  reject: []
  withdraw: []
  refresh: []
  transfer: []
  addSignBefore: []
  addSignAfter: []
  returnPrevious: []
}>()

const statusMeta = computed(() => (props.row ? leaveV1StatusOf(props.row.status) : null))

const currentNode = computed(() => props.detail?.currentNode ?? props.row?.currentNode ?? null)

/**
 * 「当前节点」字段的值。
 * 只展示节点名：办理人（`assigneeName` 在契约里是**角色名**，例如「技术部负责人」）
 * 单独成一条「当前办理人」，避免把角色名当人名拼在一起读。
 * 流程办结（currentNode 为 null）时沿用 `FLOW_ENDED_LABEL`。
 */
const currentNodeName = computed(() => currentNode.value?.nodeName ?? FLOW_ENDED_LABEL)

const currentAssignee = computed(() => currentNode.value?.assigneeName ?? '')

const isHandled = computed(() => Boolean(props.row?.handledAt))

/** 我的办理结果文案；缺 `action` 或不认识的动作时不臆造结论 */
const handledLabel = computed(() => (props.row?.action ? historyActionLabel(props.row.action) : '—'))

/** 事由统一从归一化行取（三种业务的字段名不同，归一后都叫 `reason`） */
const reason = computed(() => props.row?.reason ?? '')

const history = computed(() => props.detail?.history ?? [])

/** 只有详情才有的长文本分段（转正的工作小结、离职的交接说明） */
const detailSections = computed(() => props.detail?.sections ?? [])

const applicantInitial = computed(() => props.row?.applicantName?.slice(0, 1) || '—')

/**
 * 流程进度摘要：**只用能确证的量**。
 * - 已发生的节点数 = `history` 长度（提交申请也算一个已完成的步骤）；
 * - 当前节点 = 契约里的 `currentNode`。
 * 契约没有「节点总数」字段，当前节点之后还有没有后续审批节点无从得知，
 * 因此不写「已完成 2 / 3 节点」这种分母 —— 宁可不显示也不编一个数字。
 */
const progressSummary = computed(() => {
  if (!props.detail) return ''
  const doneCount = props.detail.history?.length ?? 0
  const node = currentNode.value
  return node ? `已完成 ${doneCount} 个节点 · 当前：${node.nodeName}` : `已完成 ${doneCount} 个节点 · 流程已结束`
})

/** 是否有任一扩展动作可执行（四个动作只在服务端允许时出现） */
const hasOperations = computed(
  () => props.canTransfer || props.canAddSignBefore || props.canAddSignAfter || props.canReturnPrevious,
)

const hasActions = computed(
  () => props.canApprove || props.canReject || props.canWithdraw || hasOperations.value,
)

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
    <div class="oa-detail__body">
      <a-skeleton v-if="!row && initialLoading" active :paragraph="{ rows: 5 }" />
      <a-empty v-else-if="!row" description="请选择左侧的申请查看详情" />

      <a-spin v-else :spinning="loading">
        <div class="oa-detail__stack">
          <a-alert
            v-if="notice"
            type="warning"
            show-icon
            message="部分信息不可用"
            :description="notice"
          />

          <!-- 审批信息：除审批流程之外的全部内容都收敛在这一张卡里 -->
          <a-card class="oa-detail__card" title="审批信息">
            <template #extra>
              <div class="oa-detail__extra">
                <a-tag v-if="statusMeta" :color="statusMeta.color">{{ statusMeta.label }}</a-tag>
                <a-button
                  type="text"
                  size="small"
                  aria-label="刷新详情"
                  :disabled="!row"
                  @click="emit('refresh')"
                >
                  <template #icon><ReloadOutlined /></template>
                </a-button>
              </div>
            </template>

            <div class="oa-detail__who">
              <a-avatar :size="28" class="oa-detail__who-avatar">{{ applicantInitial }}</a-avatar>
              <div class="oa-detail__who-main">
                <div class="oa-detail__who-name">{{ row.applicantName }}</div>
                <div v-if="row.departmentName" class="oa-detail__who-meta">{{ row.departmentName }}</div>
              </div>
              <div class="oa-detail__who-aside">
                <div class="oa-detail__who-no">申请编号 <b>{{ row.applicationId }}</b></div>
                <div class="oa-detail__who-time">提交时间 {{ wireToDisplay(row.submittedAt) }}</div>
              </div>
            </div>

            <!-- 信息密度优先：标签与取值同一行（horizontal），字段区高度大约减半，
                 省下来的纵向空间留给下面的「审批流程」 -->
            <a-descriptions class="oa-detail__fields" :column="2" layout="horizontal" size="small" :colon="false">
              <a-descriptions-item :label="row.typeFieldLabel">{{ row.typeLabel }}</a-descriptions-item>
              <!--
                时段与时长是请假/出差/报销/加班才有的量：转正与离职只有生效日期。
                这里按**数据是否为空**隐藏，而不是按业务名分支 —— 归一化层对不适用的字段给空值。
              -->
              <a-descriptions-item v-if="row.durationHours > 0" label="时长">
                {{ formatDuration(row.durationHours) }}
              </a-descriptions-item>
              <!-- 该业务独有的字段（出差的出发/目的城市、报销的金额等）由归一化层给出 -->
              <a-descriptions-item v-for="field in row.extraFields" :key="field.label" :label="field.label">
                {{ field.value }}
              </a-descriptions-item>
              <a-descriptions-item v-if="row.startTime" label="开始时间">{{ wireToDisplay(row.startTime) }}</a-descriptions-item>
              <a-descriptions-item v-if="row.endTime" label="结束时间">{{ wireToDisplay(row.endTime) }}</a-descriptions-item>
              <a-descriptions-item label="申请状态">
                <a-tag v-if="statusMeta" :color="statusMeta.color">{{ statusMeta.label }}</a-tag>
              </a-descriptions-item>
              <a-descriptions-item v-if="row.taskId" label="任务编号">{{ row.taskId }}</a-descriptions-item>
              <a-descriptions-item v-if="isHandled" label="我的办理">
                <a-tag :color="handledActionTagColor(row.action)">
                  {{ handledLabel }}
                </a-tag>
                <span class="oa-detail__handled-at">{{ wireToDisplay(row.handledAt ?? '') }}</span>
              </a-descriptions-item>
              <a-descriptions-item v-if="!isHandled" label="当前节点">{{ currentNodeName }}</a-descriptions-item>
              <a-descriptions-item v-if="!isHandled && currentAssignee" label="当前办理人">
                {{ currentAssignee }}
              </a-descriptions-item>
            </a-descriptions>

            <!-- 事由：列表摘要里没有时（如转正）整段不显示，等详情里的长文本分段给出来 -->
            <template v-if="reason">
              <a-divider class="oa-detail__divider" orientation="left" :orientation-margin="0">{{ row.reasonLabel }}</a-divider>
              <p class="oa-detail__reason">{{ reason }}</p>
            </template>

            <!-- 只有详情才有的长文本（转正的工作小结、离职的交接说明） -->
            <template v-for="section in detailSections" :key="section.label">
              <a-divider class="oa-detail__divider" orientation="left" :orientation-margin="0">{{ section.label }}</a-divider>
              <p class="oa-detail__reason">{{ section.text }}</p>
            </template>
          </a-card>

          <!-- 审批流程：独立成卡，排在审批信息下方；卡片头右侧给进度摘要 -->
          <a-card class="oa-detail__card">
            <template #title>
              <span>审批流程</span>
              <a-tag v-if="!detail" color="warning" class="oa-detail__card-tag">接口未接通</a-tag>
            </template>
            <template #extra>
              <span v-if="progressSummary" class="oa-detail__progress">{{ progressSummary }}</span>
            </template>

            <LeaveProcessTimeline
              v-if="detail"
              :history="history"
              :current-node="currentNode"
              :status="row.status"
            />
            <a-empty v-else description="详情接口尚未接通，暂不展示历史" />
          </a-card>
        </div>
      </a-spin>
    </div>

    <footer class="oa-detail__foot">
      <span class="oa-detail__foot-hint">{{ footHint }}</span>
      <a-space v-if="row && hasActions">
        <a-button v-if="canApprove" type="primary" @click="emit('approve')">同意</a-button>
        <a-button v-if="canReject" danger @click="emit('reject')">驳回</a-button>
        <!--
          四个扩展动作收进「更多操作」：底栏同时出现七个按钮会失焦。
          每一项都只按服务端 allowedActions 出现（转办/加签受每节点每轮额度限制，回退要求存在上一业务节点）。
        -->
        <a-dropdown v-if="hasOperations" placement="topRight">
          <a-button>更多操作 <DownOutlined /></a-button>
          <template #overlay>
            <a-menu>
              <a-menu-item v-if="canTransfer" key="transfer" @click="emit('transfer')">转办</a-menu-item>
              <a-menu-item v-if="canAddSignBefore" key="add-sign-before" @click="emit('addSignBefore')">
                前加签
              </a-menu-item>
              <a-menu-item v-if="canAddSignAfter" key="add-sign-after" @click="emit('addSignAfter')">
                后加签
              </a-menu-item>
              <a-menu-item v-if="canReturnPrevious" key="return-previous" @click="emit('returnPrevious')">
                回退
              </a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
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

.oa-detail__body {
  flex: 1;
  min-height: 0;
  padding: var(--oa-space);
  overflow-y: auto;
}

/* 两张卡片之间的间距由 flex gap 控制，卡片自身不再写 margin */
.oa-detail__stack {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-md);
}

.oa-detail__extra {
  display: flex;
  align-items: center;
  gap: var(--oa-space-xs);
}

.oa-detail__card-tag {
  margin-left: var(--oa-space-sm);
}

/* a-card 没有组件级 padding token，只能在页面级压缩正文内边距（颜色仍全部走令牌） */
.oa-detail__card :deep(.ant-card-body) {
  padding: var(--oa-space-sm) var(--oa-space-md);
}

/* 进度摘要：等宽数字，避免刷新前后宽度跳动 */
.oa-detail__progress {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  font-variant-numeric: tabular-nums;
}

/* 申请人概览：头像 + 姓名/部门在左，申请编号/提交时间在右。
   密度优先：间距与头像都收一档，让「审批流程」拿到更多纵向空间 */
.oa-detail__who {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  margin-bottom: var(--oa-space-sm);
}

.oa-detail__who-avatar {
  flex: none;
  background: var(--oa-primary);
}

.oa-detail__who-main {
  min-width: 0;
}

.oa-detail__who-name {
  font-size: var(--oa-font-body);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-detail__who-meta {
  margin-top: 2px;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-detail__who-aside {
  margin-left: auto;
  text-align: right;
}

.oa-detail__who-no {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  font-variant-numeric: tabular-nums;
}

.oa-detail__who-no b {
  font-size: var(--oa-font-body);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-detail__who-time {
  margin-top: 2px;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  font-variant-numeric: tabular-nums;
}

/* 字段：标签与取值同一行（horizontal），行距压到最小，列间距交给 column=2 */
.oa-detail__fields :deep(.ant-descriptions-item-label) {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-detail__fields :deep(.ant-descriptions-item-content) {
  font-size: var(--oa-font-body);
  font-weight: 500;
  color: var(--oa-text-strong);
}

/* 每一行的上下留白压紧：horizontal 布局下这才是「卡变矮」的主要来源 */
.oa-detail__fields :deep(.ant-descriptions-row > th),
.oa-detail__fields :deep(.ant-descriptions-row > td) {
  padding-bottom: var(--oa-space-xs);
}
.oa-detail__fields :deep(.ant-descriptions-item-label) {
  /* 88px 才能容纳「当前办理人」这类 5 字标签而不折行 */
  width: 88px;
  padding-inline-end: var(--oa-space-sm);
}

.oa-detail__handled-at {
  margin-left: var(--oa-space-sm);
  font-size: var(--oa-font-small);
  font-weight: 400;
  color: var(--oa-text-tertiary);
}

.oa-detail__divider {
  margin: var(--oa-space-xs) 0 var(--oa-space-sm);
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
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
  padding: var(--oa-space-md) var(--oa-space);
  border-top: 1px solid var(--oa-border-light);
}

.oa-detail__foot-hint {
  min-width: 0;
  font-size: var(--oa-font-small);
  color: var(--oa-text-secondary);
}
</style>
