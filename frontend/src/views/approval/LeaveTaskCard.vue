<script setup lang="ts">
/**
 * 审批中心左栏的「申请卡片」。
 *
 * 只负责把一行数据（待办 / 本人申请 / 已办）渲染成可点选的卡片：
 * 业务名 + 状态标 / 事由 / 起止时间 / 当前节点或我的办理 / 申请人 + 提交时间。
 * 数据获取、选中态与详情加载都在 `ApprovalCenterView.vue` 里，本组件不发请求。
 *
 * 标题只写**申请级别**的业务名（请假 / 出差 / 差旅报销），不带时长也不带子类型：
 * 子类型（事假 / 客户拜访）与时长都在右栏详情里看。行数据统一由
 * `utils/approval-merge.ts` 归一，本组件不关心行来自请假、出差还是差旅报销。
 *
 * 卡片用 `role="button"` + 键盘事件实现可点选：卡片内部是块级内容，
 * 直接套 `<button>` 会形成非法的交互元素嵌套。
 *
 * 排版稿 v2：左栏由 520px 收窄到 380px，卡片内的内边距 / 字号 / 头像 / 标签 / 行高等比缩小一档，
 * 只压缩密度，不减信息（事由、起止时间、当前节点或我的办理、申请人、提交时间全部保留）。
 */
import type { ApprovalRow } from '../../utils/approval-merge'
import { FLOW_ENDED_LABEL, handledActionTagColor, historyActionLabel, wireToDisplay } from '../../utils/leave'
import { leaveV1StatusOf } from '../../theme'

const props = defineProps<{
  /** 列表行（三种工作台、三类业务共用同一种归一化行） */
  row: ApprovalRow
  /** 是否为当前选中项 */
  active: boolean
}>()

const emit = defineEmits<{ select: [] }>()

const statusMeta = () => leaveV1StatusOf(props.row.status)

/** 已办行才有「我的办理」；其余工作台显示「当前节点」 */
const isHandled = () => Boolean(props.row.handledAt)

/** 我的办理结果文案；缺 `action` 时不臆造结论，用占位符 */
const handledLabel = () => (props.row.action ? historyActionLabel(props.row.action) : '—')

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
      <!--
        标题只写**申请级别**的业务名（请假 / 出差 / 差旅报销），不带时长：
        子类型（事假 / 客户拜访）与时长都在右栏详情里看。
      -->
      <span class="oa-task-card__title">{{ row.businessLabel }}</span>
      <a-tag class="oa-task-card__status" :color="statusMeta().color">{{ statusMeta().label }}</a-tag>
    </div>

    <dl class="oa-task-card__rows">
      <!--
        事由 / 起止时间按**是否有值**显示：没有这些字段的业务（如普通费用报销只有
        预算部门、金额、费用类型）不该出现「事由 未填写」「开始时间」这种空占位 ——
        那会把「该业务没有这个字段」误读成「申请人没填」。右栏详情用的是同一套规则。
      -->
      <div v-if="row.reason" class="oa-task-card__row">
        <dt>事由</dt>
        <dd :title="row.reason">{{ row.reason }}</dd>
      </div>
      <div v-if="row.startTime" class="oa-task-card__row">
        <dt>开始时间</dt>
        <dd>{{ wireToDisplay(row.startTime) }}</dd>
      </div>
      <div v-if="row.endTime" class="oa-task-card__row">
        <dt>结束时间</dt>
        <dd>{{ wireToDisplay(row.endTime) }}</dd>
      </div>
      <!--
        业务特有字段（出差的城市、费用报销的预算部门与金额）：卡片自己的约定是
        「只压缩密度，不减信息」，右栏详情能看到的这些字段，列表卡也应该看得到。
      -->
      <div v-for="field in row.extraFields ?? []" :key="field.label" class="oa-task-card__row">
        <dt>{{ field.label }}</dt>
        <dd :title="field.value">{{ field.value }}</dd>
      </div>
      <div v-if="isHandled()" class="oa-task-card__row">
        <dt>我的办理</dt>
        <dd class="oa-task-card__handled">
          <a-tag :color="handledActionTagColor(row.action)">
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
        <a-avatar :size="19" class="oa-task-card__avatar">{{ applicantInitial() }}</a-avatar>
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
  gap: 2px;
  padding: var(--oa-space-sm) var(--oa-space-md);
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
  font-size: var(--oa-font-small);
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
  padding-inline: 6px;
  margin-inline-end: 0;
  font-size: var(--oa-font-caption);
  line-height: 18px;
}

.oa-task-card__rows {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
}

.oa-task-card__row {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr);
  gap: var(--oa-space-xs);
  font-size: var(--oa-font-caption);
  line-height: 18px;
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
  font-size: var(--oa-font-caption);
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
