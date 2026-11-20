<script setup lang="ts">
/**
 * 会话列表（左栏）。
 *
 * - 契约 `GET /conversations` 是**页码分页**（每页最多 100，默认 30）：滚到底加载下一页；
 * - 摘要在最后一条被撤回时显示「已撤回一条消息」（契约 `lastRecalled=true` 时 `lastContent` 为 null）；
 * - 未读数用服务端算好的 `unread`（只统计对方发来、未撤回、序号大于已读位置的消息）。
 * 四态：加载中 / 加载失败可重试 / 空态（去通讯录找同事）/ 正常。
 */
import { computed } from 'vue'
import { Badge as ABadge, Button as AButton, Empty as AEmpty, Result as AResult, Spin as ASpin } from 'ant-design-vue'
import type { ImConversation } from '../../types/im'
import { conversationPreview, formatConversationTime } from '../../utils/im'

const props = withDefaults(
  defineProps<{
    conversations: ImConversation[]
    activeId?: string | null
    total?: number
    loading?: boolean
    error?: string
  }>(),
  { activeId: null, total: 0, loading: false, error: '' },
)

const emit = defineEmits<{
  select: [id: string]
  retry: []
  loadMore: []
  browse: []
}>()

const hasConversations = computed(() => props.conversations.length > 0)
const showEmpty = computed(() => !props.loading && !props.error && !hasConversations.value)

function onScroll(event: Event) {
  const element = event.target as HTMLElement
  if (element.scrollHeight - element.scrollTop - element.clientHeight < 80) emit('loadMore')
}
</script>

<template>
  <section class="oa-im-list" aria-label="会话列表">
    <header class="oa-im-list__head">
      <span class="oa-im-list__title">会话</span>
      <span class="oa-im-list__total">共 {{ total }} 个</span>
    </header>

    <a-spin v-if="loading && !hasConversations" class="oa-im-list__state" />

    <a-result
      v-else-if="error && !hasConversations"
      class="oa-im-list__state"
      status="error"
      title="会话列表加载失败"
      :sub-title="`${error}。请检查网络后重试。`"
    >
      <template #extra><a-button type="primary" @click="emit('retry')">重试</a-button></template>
    </a-result>

    <a-empty v-else-if="showEmpty" class="oa-im-list__state" description="还没有会话">
      <a-button type="primary" @click="emit('browse')">去组织通讯录找同事</a-button>
    </a-empty>

    <div v-else class="oa-im-list__scroll" @scroll="onScroll">
      <button
        v-for="conversation in conversations"
        :key="conversation.id"
        type="button"
        class="oa-im-conv"
        :class="{ 'oa-im-conv--active': conversation.id === activeId }"
        @click="emit('select', conversation.id)"
      >
        <span class="oa-im-conv__avatar">{{ conversation.peerName.slice(0, 1) }}</span>
        <span class="oa-im-conv__main">
          <span class="oa-im-conv__name">{{ conversation.peerName }}</span>
          <span class="oa-im-conv__preview">
            {{ conversationPreview(conversation.lastContent, conversation.lastRecalled) }}
          </span>
        </span>
        <span class="oa-im-conv__side">
          <span class="oa-im-conv__time">{{ formatConversationTime(conversation.updatedAt) }}</span>
          <a-badge v-if="conversation.unread > 0" :count="conversation.unread" :overflow-count="99" />
        </span>
      </button>

      <div v-if="loading" class="oa-im-list__more">正在加载…</div>
    </div>
  </section>
</template>

<style scoped>
.oa-im-list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-im-list__head {
  display: flex;
  align-items: center;
  flex: none;
  height: 48px;
  padding: 0 var(--oa-space);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-im-list__title {
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-im-list__total {
  margin-left: auto;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-im-list__state {
  flex: 1;
  padding: var(--oa-space-lg);
}

.oa-im-list__scroll {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 6px;
}

.oa-im-list__more {
  padding: var(--oa-space-sm);
  font-size: var(--oa-font-caption);
  text-align: center;
  color: var(--oa-text-tertiary);
}

/* 会话行：整行可点（button 语义），选中态用主色浅底 + 描边 */
.oa-im-conv {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px;
  font: inherit;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: var(--oa-radius);
  cursor: pointer;
}

.oa-im-conv:hover {
  background: var(--oa-bg-muted);
}

.oa-im-conv--active,
.oa-im-conv--active:hover {
  background: var(--oa-primary-soft);
  box-shadow: inset 0 0 0 1px var(--oa-primary-border);
}

.oa-im-conv__avatar {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 50%;
}

.oa-im-conv__main {
  min-width: 0;
}

.oa-im-conv__name {
  display: block;
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-im-conv__preview {
  display: block;
  margin-top: 3px;
  overflow: hidden;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-im-conv__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}

.oa-im-conv__time {
  font-size: var(--oa-font-micro);
  color: var(--oa-text-quaternary);
}
</style>
