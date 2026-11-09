<script setup lang="ts">
/**
 * 审批中心左栏的「申请卡片」。
 *
 * 只负责把一行数据（待办 / 本人申请 / 已办）渲染成可点选的卡片：
 * 假别 + 时长 + 状态标 / 事由 / 起止时间 / 当前节点或我的办理 / 申请人 + 提交时间。
 * 数据获取、选中态与详情加载都在 `ApprovalCenterView.vue` 里，本组件不发请求。
 *
 * 卡片用 `role="button"` + 键盘事件实现可点选：卡片内部是块级内容，
 * 直接套 `<button>` 会形成非法的交互元素嵌套。
 */
import type { LeaveDoneItem, LeaveSummary } from '../../types/leave'
import { approvalActionLabel, FLOW_ENDED_LABEL, formatDuration, leaveTypeLabel, wireToDisplay } from '../../utils/leave'
import { leaveV1StatusOf } from '../../theme'

/** 卡片只依赖这些字段；待办行与已办行的附加字段都可选，因此用交集类型收口 */
type CardRow = LeaveSummary & Partial<Pick<LeaveDoneItem, 'action' | 'handledAt'>>

const props = defineProps<{
  /** 列表行（三种工作台共用） */
  row: CardRow
  /** 是否为当前选中项 */
  active: boolean
}>()

const emit = defineEmits<{ select: [] }>()

const statusMeta = () => leaveV1StatusOf(props.row.status)

/** 已办行才有「我的办理」；其余工作台显示「当前节点」 */
const isHandled = () => Boolean(props.row.handledAt)

/** 我的办理结果文案；缺 `action` 时不臆造结论，用占位符 */
const handledLabel = () => (props.row.action ? approvalActionLabel(props.row.action) : '—')

const currentNodeText = () => {
  const node = props.row.currentNode
  if (!node) return FLOW_ENDED_LABEL
  return node.assigneeName ? `${node.nodeName} · ${node.assigneeName}` : node.nodeName
}

const applicantInitial = () => props.row.applicantName?.slice(0, 1) || '—'

function onSelect() {
  emit('select')
}
</script>

<template>
  <div
    class="oa-task-card"
    :class="{ 'oa-task-card--active': active }"
    role="button"
    tabindex="0"
    :aria-pressed="active"
    data-testid="approval-card"
    @click="onSelect"
    @keydown.enter.prevent="onSelect"
    @keydown.space.prevent="onSelect"
  >
    <div class="oa-task-card__head">
      <span class="oa-task-card__title">
        {{ leaveTypeLabel(row.leaveType) }}
        <span class="oa-task-card__duration">{{ formatDuration(row.durationHours) }}</span>
      </span>
      <a-tag class="oa-task-card__status" :color="statusMeta().color">{{ statusMeta().label }}</a-tag>
    </div>

    <dl class="oa-task-card__rows">
      <div class="oa-task-card__row">
        <dt>事由</dt>
        <dd :title="row.reason">{{ row.reason || '未填写' }}</dd>
      </div>
      <div class="oa-task-card__row">
        <dt>开始时间</dt>
        <dd>{{ wireToDisplay(row.startTime) }}</dd>
      </div>
      <div class="oa-task-card__row">
        <dt>结束时间</dt>
        <dd>{{ wireToDisplay(row.endTime) }}</dd>
      </div>
      <div v-if="isHandled()" class="oa-task-card__row">
        <dt>我的办理</dt>
        <dd class="oa-task-card__handled">
          <a-tag :color="row.action === 'APPROVE' ? 'success' : 'error'">
            {{ handledLabel() }}
          </a-tag>
          <span class="oa-task-card__handled-at">{{ wireToDisplay(row.handledAt ?? '') }}</span>
        </dd>
      </div>
      <div v-else class="oa-task-card__row">
        <dt>当前节点</dt>
        <dd>{{ currentNodeText() }}</dd>
      </div>
    </dl>

    <div class="oa-task-card__foot">
      <span class="oa-task-card__who">
        <a-avatar :size="22" class="oa-task-card__avatar">{{ applicantInitial() }}</a-avatar>
        {{ row.applicantName }}
        <span class="oa-task-card__dept">· {{ row.departmentName }}</span>
      </span>
      <span class="oa-task-card__submitted">提交 {{ wireToDisplay(row.submittedAt) }}</span>
    </div>
  </div>
</template>

<style scoped>
.oa-task-card {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-xs);
  padding: var(--oa-space-md) var(--oa-space);
  cursor: pointer;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-border);
  border-radius: var(--oa-radius);
  transition: border-color 0.2s, box-shadow 0.2s;
}

/* 选中态：主题色描边 + 极浅底色（与排版稿一致）。用 box-shadow 加粗描边，避免改变盒子尺寸 */
.oa-task-card--active {
  background: var(--oa-primary-soft);
  border-color: var(--oa-primary);
  box-shadow: 0 0 0 1px var(--oa-primary), var(--oa-card-shadow);
}

.oa-task-card:focus-visible {
  outline: 2px solid var(--oa-primary);
  outline-offset: 2px;
}

.oa-task-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space-sm);
}

.oa-task-card__title {
  min-width: 0;
  overflow: hidden;
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-task-card__duration {
  margin-left: var(--oa-space-xs);
  font-size: var(--oa-font-caption);
  font-weight: 400;
  color: var(--oa-text-tertiary);
}

.oa-task-card__status {
  flex: none;
  margin-inline-end: 0;
}

.oa-task-card__rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
}

.oa-task-card__row {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: var(--oa-space-xs);
  font-size: var(--oa-font-small);
  line-height: 20px;
}

.oa-task-card__row dt {
  color: var(--oa-text-tertiary);
}

.oa-task-card__row dd {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--oa-text);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-task-card__handled {
  display: flex;
  align-items: center;
  gap: var(--oa-space-xs);
}

.oa-task-card__handled-at {
  color: var(--oa-text-tertiary);
}

.oa-task-card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space-sm);
  margin-top: var(--oa-space-xs);
  padding-top: var(--oa-space-sm);
  border-top: 1px solid var(--oa-border-light);
}

.oa-task-card__who {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: var(--oa-font-small);
  color: var(--oa-text);
}

.oa-task-card__avatar {
  flex: none;
  background: var(--oa-primary);
}

.oa-task-card__dept {
  overflow: hidden;
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-task-card__submitted {
  flex: none;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}
</style>
