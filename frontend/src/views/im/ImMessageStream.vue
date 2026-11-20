<script setup lang="ts">
/**
 * 消息流（右栏主体）。
 *
 * 关键口径：
 * - 我的消息靠 `senderId !== 会话的 peerId` 判定，不需要额外拿当前员工 ID；
 * - **已读只在消息实际展示时上报**：只统计「完整落在可视区内」的消息，取最大序号，
 *   页面不可见（切标签页）时不上报；服务端只允许阅读位置前进；
 * - 撤回：仅自己的消息、且在 2 分钟窗口内显示入口（窗口最终由服务端判定，被拒时如实提示）；
 * - 发送失败的消息留在流里，可点击重试（复用原 clientMessageId，不会重复发送）；
 * - 界面不写规则文案：只留状态（已读 / 未读 / 发送失败 / 撤回提示）。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Empty as AEmpty, Popconfirm as APopconfirm, Result as AResult, Spin as ASpin } from 'ant-design-vue'
import type { ImMessage } from '../../types/im'
import type { PendingMessage } from '../../stores/im'
import {
  compareSequence,
  formatDayLabel,
  formatMessageTime,
  isWithinRecallWindow,
  recalledLabel,
} from '../../utils/im'

const props = withDefaults(
  defineProps<{
    messages: ImMessage[]
    pending: PendingMessage[]
    peerId: string
    /** 对方姓名（气泡头像取首字） */
    peerName?: string
    /** 本人姓名（自己的气泡头像取首字） */
    myName?: string
    loading?: boolean
    error?: string
    hasOlder?: boolean
  }>(),
  { peerName: '', myName: '我', loading: false, error: '', hasOlder: false },
)

const emit = defineEmits<{
  loadOlder: []
  retry: [clientMessageId: string]
  recall: [messageId: string]
  read: [sequence: string]
  reload: []
}>()

type Item = { kind: 'day'; key: string; label: string } | { kind: 'message'; key: string; message: ImMessage }

const streamRef = ref<HTMLElement | null>(null)
const READ_THROTTLE_MS = 500
const AT_BOTTOM_PX = 40
let readTimer: ReturnType<typeof setTimeout> | null = null

const isMine = (message: ImMessage) => message.senderId !== props.peerId
const isRecalled = (message: ImMessage) => message.recalledAt !== null || message.content === null

/** 日期分隔 + 消息，按序号升序（store 已保证顺序） */
const items = computed<Item[]>(() => {
  const list: Item[] = []
  let lastLabel = ''
  for (const message of props.messages) {
    const label = formatDayLabel(message.sentAt)
    if (label && label !== lastLabel) {
      list.push({ kind: 'day', key: `day-${label}-${message.id}`, label })
      lastLabel = label
    }
    list.push({ kind: 'message', key: message.id, message })
  }
  // 待发/失败的消息总在最后；如果它们的日期与最后一条不同，补一个分隔
  if (props.pending.length > 0) {
    const today = formatDayLabel(new Date().toISOString())
    if (today && today !== lastLabel) list.push({ kind: 'day', key: `day-${today}-pending`, label: today })
  }
  return list
})

const isEmpty = computed(
  () => !props.loading && !props.error && props.messages.length === 0 && props.pending.length === 0,
)

/** 取「完整落在可视区内」的最大序号；没有这样的消息时返回 null */
function visibleMaxSequence(): string | null {
  const container = streamRef.value
  if (!container) return null
  const box = container.getBoundingClientRect()
  let max: string | null = null
  for (const element of container.querySelectorAll<HTMLElement>('[data-sequence]')) {
    const rect = element.getBoundingClientRect()
    if (rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1) {
      const sequence = element.dataset.sequence
      if (sequence && (max === null || compareSequence(sequence, max) > 0)) max = sequence
    }
  }
  return max
}

function reportVisibleRead() {
  if (readTimer !== null) return
  readTimer = setTimeout(() => {
    readTimer = null
    if (document.visibilityState !== 'visible') return
    const sequence = visibleMaxSequence()
    if (sequence) emit('read', sequence)
  }, READ_THROTTLE_MS)
}

function onScroll() {
  const container = streamRef.value
  if (!container) return
  if (container.scrollTop < AT_BOTTOM_PX && props.hasOlder && !props.loading) emit('loadOlder')
  reportVisibleRead()
}

function onVisibilityChange() {
  if (document.visibilityState === 'visible') reportVisibleRead()
}

function scrollToBottom() {
  const container = streamRef.value
  if (container) container.scrollTop = container.scrollHeight
}

/** 新消息到达时：只有本来就在底部才自动滚到底，避免打断向上翻历史 */
function isAtBottom(): boolean {
  const container = streamRef.value
  if (!container) return true
  return container.scrollHeight - container.scrollTop - container.clientHeight <= AT_BOTTOM_PX
}

watch(
  () => [props.messages.length, props.pending.length],
  async (_next, _prev) => {
    const stick = isAtBottom()
    await nextTick()
    if (stick) scrollToBottom()
    reportVisibleRead()
  },
)

onMounted(() => {
  document.addEventListener('visibilitychange', onVisibilityChange)
  scrollToBottom()
  reportVisibleRead()
})

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibilityChange)
  if (readTimer !== null) clearTimeout(readTimer)
})
</script>

<template>
  <div class="oa-im-stream">
    <a-spin v-if="loading && messages.length === 0" class="oa-im-stream__state" />

    <a-result
      v-else-if="error && messages.length === 0"
      class="oa-im-stream__state"
      status="error"
      title="消息加载失败"
      :sub-title="`${error}。请重试。`"
    >
      <template #extra><a-button type="primary" @click="emit('reload')">重试</a-button></template>
    </a-result>

    <a-empty v-else-if="isEmpty" class="oa-im-stream__state" description="还没有消息" />

    <div v-else ref="streamRef" class="oa-im-stream__scroll" @scroll="onScroll">
      <div v-if="loading" class="oa-im-stream__loading">正在加载更早的消息…</div>

      <template v-for="item in items" :key="item.key">
        <div v-if="item.kind === 'day'" class="oa-im-stream__day">{{ item.label }}</div>

        <div v-else-if="isRecalled(item.message)" class="oa-im-stream__system">
          {{ recalledLabel(isMine(item.message)) }}
        </div>

        <div
          v-else
          class="oa-im-msg"
          :class="{ 'oa-im-msg--mine': isMine(item.message) }"
          :data-sequence="item.message.sequence"
        >
          <span class="oa-im-msg__avatar">
            {{ isMine(item.message) ? myName.slice(0, 1) : peerName.slice(0, 1) }}
          </span>
          <div class="oa-im-msg__body">
            <div class="oa-im-bubble" :class="isMine(item.message) ? 'oa-im-bubble--mine' : 'oa-im-bubble--peer'">
              {{ item.message.content }}
            </div>
            <div class="oa-im-msg__meta">
              <span>{{ formatMessageTime(item.message.sentAt) }}</span>
              <template v-if="isMine(item.message)">
                <span class="oa-im-msg__read">{{ item.message.readByPeer ? '已读' : '未读' }}</span>
                <a-popconfirm
                  v-if="isWithinRecallWindow(item.message.sentAt)"
                  title="撤回这条消息？"
                  ok-text="撤回"
                  cancel-text="取消"
                  @confirm="emit('recall', item.message.id)"
                >
                  <button type="button" class="oa-im-msg__link">撤回</button>
                </a-popconfirm>
              </template>
            </div>
          </div>
        </div>
      </template>

      <!-- 本地待发 / 失败的消息 -->
      <div v-for="entry in pending" :key="entry.clientMessageId" class="oa-im-msg oa-im-msg--mine">
        <span class="oa-im-msg__avatar">{{ myName.slice(0, 1) }}</span>
        <div class="oa-im-msg__body">
          <div class="oa-im-bubble oa-im-bubble--mine">{{ entry.content }}</div>
          <div class="oa-im-msg__meta">
            <span v-if="entry.state === 'sending'">发送中…</span>
            <button v-else type="button" class="oa-im-msg__link oa-im-msg__link--error" @click="emit('retry', entry.clientMessageId)">
              发送失败
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.oa-im-stream {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.oa-im-stream__state {
  flex: 1;
  padding: var(--oa-space-lg);
}

.oa-im-stream__scroll {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 14px;
  min-height: 0;
  overflow: auto;
  padding: var(--oa-space) var(--oa-space-lg);
  background: var(--oa-chat-stream);
}

.oa-im-stream__loading {
  align-self: center;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-im-stream__day {
  align-self: center;
  padding: 2px 10px;
  font-size: var(--oa-font-micro);
  color: var(--oa-text-tertiary);
  background: var(--oa-chat-day-chip);
  border-radius: 10px;
}

.oa-im-stream__system {
  align-self: center;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-quaternary);
}

.oa-im-msg {
  display: flex;
  gap: 10px;
}

.oa-im-msg--mine {
  flex-direction: row-reverse;
}

.oa-im-msg__avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 50%;
}

.oa-im-msg__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-width: 64%;
}

.oa-im-msg--mine .oa-im-msg__body {
  align-items: flex-end;
}

.oa-im-bubble {
  padding: 9px 12px;
  font-size: var(--oa-font-small);
  line-height: 1.65;
  word-break: break-word;
  border-radius: var(--oa-radius);
}

/* 自己的气泡：浅蓝 + 深蓝文字，与头像/主按钮的主蓝拉开层次（令牌见 oaChat） */
.oa-im-bubble--mine {
  color: var(--oa-chat-bubble-mine-text);
  background: var(--oa-chat-bubble-mine);
}

.oa-im-bubble--peer {
  color: var(--oa-text);
  background: var(--oa-chat-bubble-peer);
  border: 1px solid var(--oa-chat-bubble-peer-border);
}

.oa-im-msg__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--oa-font-micro);
  color: var(--oa-text-quaternary);
}

.oa-im-msg__read {
  color: var(--oa-text-tertiary);
}

.oa-im-msg__link {
  padding: 0;
  font: inherit;
  color: var(--oa-primary);
  background: none;
  border: none;
  cursor: pointer;
}

.oa-im-msg__link--error {
  color: var(--oa-semantic-error);
}
</style>
