<script setup lang="ts">
/**
 * 审批流程时间线（右栏）。
 *
 * 数据来自详情接口的两个字段：`history`（已发生动作）与 `currentNode`（当前节点）。
 * **不臆造未来节点**：契约里只有这两个来源，未到达的审批人不得凭空补出来。
 * 流程办结（`currentNode` 为 null）时补一条「流程已结束」结束条。
 *
 * 说明：这里没有用 `a-steps` / `a-timeline`。两者的图标位由组件内部固定尺寸与定位控制，
 * 要在图标里同时放「头像 + 状态角标」需要大范围覆盖组件内部类名（tail / head / icon），
 * 比自绘一条只有布局与连接线的轨道更脆弱；本组件不含交互，仅做排布。
 */
import { computed } from 'vue'
import type { LeaveHistoryItem, LeaveNode } from '../../types/leave'
import { FLOW_ENDED_LABEL, historyActionLabel, wireToDisplay } from '../../utils/leave'
import { leaveV1StatusOf } from '../../theme'

type Tone = 'success' | 'process' | 'error' | 'neutral'

interface ProcessStep {
  key: string
  /** 头像里的字；当前节点没有具体办理人时为空，改用图标 */
  initial: string
  /** 当前节点没有具体办理人时显示的人形图标 */
  roleIcon: boolean
  actorName: string
  nodeName?: string | null
  time: string
  stateLabel: string
  tone: Tone
  comment?: string | null
}

const props = defineProps<{
  /** 审批历史，按服务端返回次序 */
  history: LeaveHistoryItem[]
  /** 当前节点；流程办结时为 null */
  currentNode?: LeaveNode | null
  /** 申请最终状态（用于结束条文案） */
  status: string
}>()

const TONE_BY_ACTION: Record<string, Tone> = {
  SUBMIT: 'success',
  APPROVE: 'success',
  REJECT: 'error',
  WITHDRAW: 'neutral',
}

/** 已发生的动作 + 当前节点；不含未到达节点 */
const steps = computed<ProcessStep[]>(() => {
  const list: ProcessStep[] = props.history.map((item, index) => ({
    key: `history-${index}`,
    initial: item.actorName?.slice(0, 1) || '—',
    roleIcon: false,
    actorName: item.actorName || '未知办理人',
    nodeName: item.nodeName ?? null,
    time: wireToDisplay(item.occurredAt),
    stateLabel: historyActionLabel(item.action),
    tone: TONE_BY_ACTION[item.action] ?? 'neutral',
    comment: item.comment ?? null,
  }))

  if (props.currentNode) {
    const assignee = props.currentNode.assigneeName
    list.push({
      key: 'current-node',
      initial: assignee?.slice(0, 1) || '',
      roleIcon: !assignee,
      actorName: assignee || props.currentNode.nodeName,
      nodeName: props.currentNode.nodeName,
      time: '',
      stateLabel: '审批中',
      tone: 'process',
      comment: null,
    })
  }
  return list
})

/** 流程是否已办结（契约：办结时 currentNode 为 null） */
const ended = computed(() => !props.currentNode)

const endedLabel = computed(() => leaveV1StatusOf(props.status).label)

const endedTone = computed<Tone>(() => {
  const tone = leaveV1StatusOf(props.status).tone
  if (tone === 'success') return 'success'
  if (tone === 'error') return 'error'
  return 'neutral'
})
</script>

<template>
  <div class="oa-process" data-testid="approval-process">
    <ol class="oa-process__steps">
      <li
        v-for="(step, index) in steps"
        :key="step.key"
        class="oa-process__step"
        :class="{ 'oa-process__step--last': index === steps.length - 1 }"
      >
        <div class="oa-process__rail">
          <span class="oa-process__avatar" :class="`oa-process__avatar--${step.tone}`">
            <a-avatar :size="36">
              <template v-if="step.roleIcon"><UserOutlined /></template>
              <template v-else>{{ step.initial || '·' }}</template>
            </a-avatar>
            <span class="oa-process__badge" :class="`oa-process__badge--${step.tone}`">
              <CheckOutlined v-if="step.tone === 'success'" />
              <CloseOutlined v-else-if="step.tone === 'error'" />
              <ClockCircleOutlined v-else-if="step.tone === 'process'" />
              <MinusOutlined v-else />
            </span>
          </span>
        </div>

        <div class="oa-process__body">
          <div class="oa-process__head">
            <span class="oa-process__name">{{ step.actorName }}</span>
            <a-tag v-if="step.nodeName" class="oa-process__chip">{{ step.nodeName }}</a-tag>
            <span class="oa-process__time">{{ step.time }}</span>
          </div>
          <div class="oa-process__state" :class="`oa-process__state--${step.tone}`">
            {{ step.stateLabel }}
          </div>
          <div v-if="step.comment" class="oa-process__comment">
            <span class="oa-process__comment-label">审批意见：</span>{{ step.comment }}
          </div>
        </div>
      </li>
    </ol>

    <!-- 办结后的结束条：只表达「流程已结束 + 最终状态」，不补造结束时间字段 -->
    <div v-if="ended" class="oa-process__end" :class="`oa-process__end--${endedTone}`">
      <CheckCircleOutlined v-if="endedTone === 'success'" class="oa-process__end-icon" />
      <CloseCircleOutlined v-else-if="endedTone === 'error'" class="oa-process__end-icon" />
      <MinusCircleOutlined v-else class="oa-process__end-icon" />
      <span>{{ FLOW_ENDED_LABEL }} · {{ endedLabel }}</span>
    </div>
  </div>
</template>

<style scoped>
.oa-process {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-md);
}

.oa-process__steps {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.oa-process__step {
  position: relative;
  display: flex;
  gap: var(--oa-space-md);
  padding-bottom: var(--oa-space);
}

.oa-process__step--last {
  padding-bottom: 0;
}

.oa-process__rail {
  position: relative;
  flex: none;
}

/* 节点之间的竖向连接线（最后一段不画） */
.oa-process__step:not(.oa-process__step--last) .oa-process__rail::after {
  position: absolute;
  top: 42px;
  bottom: -2px;
  left: 17px;
  width: 2px;
  background: var(--oa-border-light);
  content: "";
}

.oa-process__avatar {
  position: relative;
  display: block;
}

.oa-process__avatar--success :deep(.ant-avatar) {
  background: var(--oa-semantic-success);
}

.oa-process__avatar--process :deep(.ant-avatar) {
  background: var(--oa-primary);
}

.oa-process__avatar--error :deep(.ant-avatar) {
  background: var(--oa-semantic-error);
}

.oa-process__avatar--neutral :deep(.ant-avatar) {
  color: var(--oa-text-secondary);
  background: var(--oa-bg-muted);
  border: 1px solid var(--oa-border);
}

/* 头像右下角的状态角标：白描边把角标从头像上「切」出来（尺寸见 tokens.ts 的 oaProcessBadge） */
.oa-process__badge {
  position: absolute;
  right: var(--oa-process-badge-offset);
  bottom: var(--oa-process-badge-offset);
  display: grid;
  place-items: center;
  width: var(--oa-process-badge-size);
  height: var(--oa-process-badge-size);
  font-size: var(--oa-process-badge-icon);
  color: var(--oa-text-on-primary);
  border: 2px solid var(--oa-bg-container);
  border-radius: 50%;
}

.oa-process__badge--success {
  background: var(--oa-semantic-success);
}

.oa-process__badge--process {
  background: var(--oa-primary);
}

.oa-process__badge--error {
  background: var(--oa-semantic-error);
}

.oa-process__badge--neutral {
  color: var(--oa-text-tertiary);
  background: var(--oa-bg-container);
  border-color: var(--oa-border);
}

.oa-process__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.oa-process__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--oa-space-sm);
}

.oa-process__name {
  font-size: var(--oa-font-body);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-process__chip {
  margin-inline-end: 0;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-secondary);
  background: var(--oa-bg-muted);
  border-color: var(--oa-border-light);
}

.oa-process__time {
  margin-left: auto;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  white-space: nowrap;
}

.oa-process__state {
  font-size: var(--oa-font-small);
  line-height: 20px;
}

.oa-process__state--success {
  color: var(--oa-semantic-success);
}

.oa-process__state--process {
  color: var(--oa-primary);
}

.oa-process__state--error {
  color: var(--oa-semantic-error);
}

.oa-process__state--neutral {
  color: var(--oa-text-tertiary);
}

.oa-process__comment {
  margin-top: var(--oa-space-xs);
  padding: 6px var(--oa-space-sm);
  font-size: var(--oa-font-small);
  line-height: 1.6;
  color: var(--oa-text);
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius-sm);
}

.oa-process__comment-label {
  color: var(--oa-text-tertiary);
}

/* 结束条：与节点文字左对齐（让开 36px 头像列 + 12px 间距） */
.oa-process__end {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  margin-left: 48px;
  padding: var(--oa-space-sm) var(--oa-space-md);
  font-size: var(--oa-font-caption);
  color: var(--oa-text-secondary);
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius);
}

.oa-process__end--success .oa-process__end-icon {
  color: var(--oa-semantic-success);
}

.oa-process__end--error .oa-process__end-icon {
  color: var(--oa-semantic-error);
}

.oa-process__end--neutral .oa-process__end-icon {
  color: var(--oa-text-tertiary);
}
</style>
