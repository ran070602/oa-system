<script setup lang="ts">
/**
 * 审批流程轨道（右栏「审批流程」卡片内）。
 *
 * 数据来自详情接口的两个字段：`history`（已发生动作）与 `currentNode`（当前节点）。
 * **不臆造未来节点**：契约里只有这两个来源，未到达的审批人不得凭空补出来。
 * 流程办结（`currentNode` 为 null）时补一条「流程已结束」结束条。
 *
 * 说明：这里没有用 `a-steps` / `a-timeline`。两者的图标位由组件内部固定尺寸与定位控制，
 * 要在图标里同时放「头像 + 状态角标」需要大范围覆盖组件内部类名（tail / head / icon），
 * 比自绘一条只有布局与连接线的轨道更脆弱；本组件不含交互，仅做排布。
 *
 * 排版稿 v2 的信息加重（**只改排版与信息，数据来源不变**）：
 * - 「处理用时 / 等待时长」全部由 `history` 里已有的 `occurredAt` 相减得到，不新增字段：
 *   已发生节点的处理用时 = 本节点动作时间 − 上一个已发生动作时间；
 *   当前节点的等待时长 = 最后一个已发生动作时间 → 渲染时刻（北京时间）；
 * - 审批意见原文单独成引用块，不截断、不改写；
 * - 当前节点整块高亮（主题色浅底 + 描边），并写明它办结后的流程走向；
 * - 「流程结束」里程碑在流程进行中整体置灰。契约没有节点总数字段，
 *   所以这里只画一个**静态里程碑**（不占 `li`、不写剩余节点数），不补造审批人。
 */
import { computed } from 'vue'
// 三类业务的 history / currentNode 字段形状一致，只有 ction 需要放宽成 string（后端返回的枚举各业务略有差异）
import type { ApprovalHistoryItem, ApprovalNode } from '../../utils/approval-merge'
import { FLOW_ENDED_LABEL, beijingNowWallClock, historyActionLabel, historyNoteLabel, wireToDisplay } from '../../utils/leave'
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
  /** 意见栏标题：审批结论叫「审批意见」，转办/加签/回退各有各的叫法 */
  noteLabel: string
  /** 扩展动作的目标人（转办 / 加签 / 回退才有），显示成「→ 姓名」 */
  targetName?: string | null
  tone: Tone
  comment?: string | null
  /** 当前节点：整块高亮，并展示「通过后」的流程走向 */
  current: boolean
  /** 处理用时（已发生节点）或等待时长（当前节点）；没有可确证的时间差时为空 */
  durationText?: string
}

const props = defineProps<{
  /** 审批历史，按服务端返回次序 */
  history: ApprovalHistoryItem[]
  /** 当前节点；流程办结时为 null */
  currentNode?: ApprovalNode | null
  /** 申请最终状态（用于结束条文案） */
  status: string
}>()

const TONE_BY_ACTION: Record<string, Tone> = {
  SUBMIT: 'success',
  APPROVE: 'success',
  REJECT: 'error',
  WITHDRAW: 'neutral',
  /*
   * 通用审批扩展动作：既不是「同意」也不是「驳回」——转办只是换人、加签只是安排、
   * 回退只是让上一节点重审。用 process（进行中/中性）色调，避免与审批结论混淆。
   */
  TRANSFER: 'process',
  ADD_SIGN_BEFORE: 'process',
  ADD_SIGN_AFTER: 'process',
  RETURN_PREVIOUS: 'process',
}

/**
 * 两个北京时间串（线上格式或墙上时间）之间的整分钟差。
 * 与 `utils/leave.ts` 的处理方式一致：把墙上时间当 UTC 解析后相减，
 * 不让浏览器本地时区参与运算；解析失败返回 null，调用方据此不显示时长。
 */
function minutesBetween(fromTime: string, toTime: string): number | null {
  const from = Date.parse(`${fromTime.slice(0, 16).replace(' ', 'T')}:00Z`)
  const to = Date.parse(`${toTime.slice(0, 16).replace(' ', 'T')}:00Z`)
  if (Number.isNaN(from) || Number.isNaN(to)) return null
  return Math.round((to - from) / (60 * 1000))
}

/** 时长展示：`3 小时 41 分`。只由可确证的分差生成，不做任何推算与补齐。 */
function formatGap(minutes: number): string {
  if (minutes < 1) return '不足 1 分钟'
  const days = Math.floor(minutes / (24 * 60))
  const hours = Math.floor((minutes % (24 * 60)) / 60)
  const mins = minutes % 60
  const parts: string[] = []
  if (days > 0) parts.push(`${days} 天`)
  if (hours > 0) parts.push(`${hours} 小时`)
  if (mins > 0) parts.push(`${mins} 分`)
  return parts.join(' ')
}

/** 已发生的动作 + 当前节点；不含未到达节点 */
const steps = computed<ProcessStep[]>(() => {
  const list: ProcessStep[] = props.history.map((item, index) => {
    const previous = index > 0 ? props.history[index - 1] : null
    // 「提交申请」是一次瞬时动作，前面没有可减的对象，因此不显示处理用时
    const gap = previous ? minutesBetween(previous.occurredAt, item.occurredAt) : null
    return {
      key: `history-${index}`,
      initial: item.actorName?.slice(0, 1) || '—',
      roleIcon: false,
      actorName: item.actorName || '未知办理人',
      nodeName: item.nodeName ?? null,
      time: wireToDisplay(item.occurredAt),
      stateLabel: historyActionLabel(item.action),
      noteLabel: historyNoteLabel(item.action),
      targetName: item.targetEmployeeName ?? null,
      tone: TONE_BY_ACTION[item.action] ?? 'neutral',
      comment: item.comment ?? null,
      current: false,
      durationText: gap !== null && gap >= 0 ? `处理用时 ${formatGap(gap)}` : undefined,
    }
  })

  if (props.currentNode) {
    const assignee = props.currentNode.assigneeName
    const last = props.history.length ? props.history[props.history.length - 1] : null
    // 等待时长按**渲染时刻**算一次，不挂定时器：拿到的时间差在刷新前保持不变，
    // 避免为了一个弱信息引入常驻计时器；负值（时钟异常/数据异常）一律不显示。
    const waited = last ? minutesBetween(last.occurredAt, beijingNowWallClock()) : null
    list.push({
      key: 'current-node',
      initial: assignee?.slice(0, 1) || '',
      roleIcon: !assignee,
      actorName: assignee || props.currentNode.nodeName || '',
      nodeName: props.currentNode.nodeName ?? null,
      time: '',
      stateLabel: '审批中',
      noteLabel: '说明',
      tone: 'process',
      comment: null,
      current: true,
      durationText: waited !== null && waited >= 0 ? `已等待 ${formatGap(waited)}` : undefined,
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
        :class="{
          'oa-process__step--last': index === steps.length - 1,
          'oa-process__step--now': step.current,
        }"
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
            <!-- 扩展动作的目标人（转办/加签/回退）：没有它就看不出这一步把任务交给了谁 -->
            <span v-if="step.targetName" class="oa-process__target">→ {{ step.targetName }}</span>
          </div>
          <div v-if="step.durationText" class="oa-process__info">{{ step.durationText }}</div>
          <!-- 走向只描述「本节点办结后会怎样」，不写剩余节点数：契约没有节点总数字段 -->
          <div v-if="step.current" class="oa-process__hint">
            本节点办结后：还有后续节点则继续流转，没有则流程结束；驳回则流程直接结束。
          </div>
          <div v-if="step.comment" class="oa-process__note" :class="`oa-process__note--${step.tone}`">
            <span class="oa-process__note-label">{{ step.noteLabel }}</span>
            <blockquote class="oa-process__note-text">{{ step.comment }}</blockquote>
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

    <!-- 流程进行中：把「流程结束」画成一条**灰色、未开始**的静态里程碑（不是 li，不占步骤，也不写剩余节点数） -->
    <div v-else class="oa-process__pending">
      <MinusCircleOutlined class="oa-process__pending-icon" />
      <span class="oa-process__pending-title">流程结束</span>
      <span class="oa-process__pending-chip">未开始</span>
      <span class="oa-process__pending-hint">全部节点通过后流程结束</span>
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

/*
 * 节点之间的竖向连接线（最后一段不画）。
 * 校准要点（v2）：线要**上接上一个节点、下连下一个节点** ——
 * 起点取头像底边（36px），终点向下跨过本节点的 padding-bottom（`--oa-space`）正好落在
 * 下一个节点头像的上沿，因此同一列表里有几条节点就有连续的一条轨道，不留断口。
 */
.oa-process__step:not(.oa-process__step--last) .oa-process__rail::after {
  position: absolute;
  top: 36px;
  bottom: calc(-1 * var(--oa-space));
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

/*
 * 当前节点整块高亮：主题色浅底 + 描边。
 * 排版稿用负 margin 把高亮块「贴」回头像中线，这里改为只加内边距 ——
 * 负 margin 会让轨道与后续节点的间距在不同内容长度下漂移，属于规范里不推荐的脆弱布局。
 */
.oa-process__step--now .oa-process__body {
  padding: var(--oa-space-sm) var(--oa-space-md);
  background: var(--oa-primary-soft);
  border: 1px solid var(--oa-primary-border);
  border-radius: var(--oa-radius);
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

/* 目标人跟在状态词后面（「转办 → 张三」），弱化一档，避免和状态词抢注意力 */
.oa-process__target {
  margin-left: var(--oa-space-xs);
  color: var(--oa-text-secondary);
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

/* 处理用时 / 等待时长：从 history 的时间差直接得来，数字用等宽数字便于纵向比对 */
.oa-process__info {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  font-variant-numeric: tabular-nums;
}

/* 当前节点的「办结后走向」说明：与用时区分层级，不抢状态文案的视觉重量 */
.oa-process__hint {
  margin-top: 2px;
  font-size: var(--oa-font-caption);
  line-height: 1.6;
  color: var(--oa-text-secondary);
}

/* 审批意见原文：独立引用块（左侧色条 + 浅底），原文直出，不截断不改写 */
.oa-process__note {
  margin-top: var(--oa-space-sm);
  padding: var(--oa-space-sm) var(--oa-space-md);
  background: var(--oa-bg-muted);
  border-left: 3px solid var(--oa-border);
  border-radius: 0 var(--oa-radius-sm) var(--oa-radius-sm) 0;
}

.oa-process__note--success {
  border-left-color: var(--oa-semantic-success);
}

.oa-process__note--error {
  border-left-color: var(--oa-semantic-error);
}

/* 当前节点高亮块内是浅蓝底，意见改用白底 + 主题色左条，保证引文仍然可读 */
.oa-process__note--process {
  background: var(--oa-bg-container);
  border-left-color: var(--oa-primary);
}

.oa-process__note-label {
  display: block;
  margin-bottom: 2px;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-process__note-text {
  margin: 0;
  font-size: var(--oa-font-small);
  line-height: 1.6;
  color: var(--oa-text);
  white-space: pre-wrap;
  word-break: break-word;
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

/* 「流程结束」里程碑（流程进行中）：整体置灰，读作「未开始」而不是「已完成」 */
.oa-process__pending {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  margin-left: 48px;
  padding: var(--oa-space-sm) var(--oa-space-md);
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  background: var(--oa-bg-muted);
  border: 1px dashed var(--oa-border);
  border-radius: var(--oa-radius);
}

.oa-process__pending-icon {
  color: var(--oa-text-tertiary);
}

.oa-process__pending-title {
  color: var(--oa-text-secondary);
}

.oa-process__pending-chip {
  padding: 0 6px;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius-sm);
}

.oa-process__pending-hint {
  margin-left: auto;
  white-space: nowrap;
}
</style>
