<script setup lang="ts">
/**
 * 即时通讯（单聊）页面。
 *
 * - 深链：`/im/:conversationId`，从组织通讯录「发消息」或刷新页面都能直接落到同一会话；
 * - 页面**不自己建 WebSocket**：连接与未读由 `AppLayout` 常驻（登录后即连），这里只消费 store；
 * - 契约用 **404** 表示「无权查看 / 不存在」，前端不区分两者（区分等于泄露会话是否存在）；
 * - 一屏两栏：左会话列表 + 右消息流与输入区。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { Empty as AEmpty, Result as AResult, message } from 'ant-design-vue'
import { useRoute, useRouter } from 'vue-router'
import { ApiError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { useImStore } from '../../stores/im'
import ImComposer from './ImComposer.vue'
import ImConversationList from './ImConversationList.vue'
import ImMessageStream from './ImMessageStream.vue'

const route = useRoute()
const router = useRouter()
const store = useImStore()
const auth = useAuthStore()

const notFound = ref(false)
const conversationId = computed(() => {
  const raw = route.params.conversationId
  return typeof raw === 'string' && raw.length > 0 ? raw : null
})
const myName = computed(() => auth.currentUser?.name ?? '我')
const peerName = computed(() => store.activeConversation?.peerName ?? '')
const peerId = computed(() => store.activeConversation?.peerId ?? '')
const hasOlder = computed(() => (conversationId.value ? store.hasOlder[conversationId.value] !== false : false))

watch(
  conversationId,
  async (id) => {
    notFound.value = false
    if (!id) {
      store.closeConversation()
      return
    }
    try {
      await store.openConversation(id)
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) notFound.value = true
    }
  },
  { immediate: true },
)

onMounted(() => {
  void store.refreshConversations().catch(() => undefined)
  void store.refreshUnread()
})

function selectConversation(id: string) {
  void router.push(`/im/${id}`)
}

function backToList() {
  void router.replace('/im')
}

function goContacts() {
  void router.push('/contacts')
}

async function onSend(content: string) {
  const reason = await store.sendMessage(content)
  if (reason) message.error(reason)
}

async function onRetry(clientMessageId: string) {
  const reason = await store.retryPending(clientMessageId)
  if (reason) message.error(reason)
}

async function onRecall(messageId: string) {
  try {
    await store.recallMessage(messageId)
  } catch (error) {
    message.error(error instanceof ApiError ? error.message : '撤回失败，请稍后重试')
  }
}

function onRead(sequence: string) {
  void store.reportRead(sequence)
}

function retryLoad() {
  const id = conversationId.value
  if (id) void store.openConversation(id).catch(() => undefined)
}
</script>

<template>
  <div class="oa-im">
    <im-conversation-list
      :conversations="store.conversations"
      :active-id="conversationId"
      :total="store.conversationTotal"
      :loading="store.listLoading"
      :error="store.listError"
      @select="selectConversation"
      @retry="store.refreshConversations().catch(() => undefined)"
      @load-more="store.loadMoreConversations()"
      @browse="goContacts"
    />

    <section class="oa-im__chat">
      <a-result
        v-if="notFound"
        class="oa-im__state"
        status="404"
        title="会话不存在或你无权访问"
        sub-title="该会话可能已被移除，或不属于当前账号。"
      >
        <template #extra><a-button type="primary" @click="backToList">返回会话列表</a-button></template>
      </a-result>

      <template v-else-if="conversationId">
        <header class="oa-im__head">
          <span class="oa-im__avatar">{{ peerName.slice(0, 1) }}</span>
          <span class="oa-im__name">{{ peerName || '会话' }}</span>
          <span v-if="store.wsState !== 'ready'" class="oa-im__reconnecting">实时提醒已断开，正在重连</span>
        </header>

        <im-message-stream
          :messages="store.activeMessages"
          :pending="store.activePending"
          :peer-id="peerId"
          :peer-name="peerName"
          :my-name="myName"
          :loading="store.chatLoading"
          :error="store.chatError"
          :has-older="hasOlder"
          @load-older="store.loadOlder()"
          @reload="retryLoad"
          @read="onRead"
          @retry="onRetry"
          @recall="onRecall"
        />

        <im-composer @send="onSend" />
      </template>

      <a-empty v-else class="oa-im__state" description="选择左侧的一个会话开始聊天">
        <a-button type="primary" @click="goContacts">去组织通讯录找同事</a-button>
      </a-empty>
    </section>
  </div>
</template>

<style scoped>
.oa-im {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: var(--oa-content-gap);
  flex: 1;
  min-height: 0;
}

.oa-im__chat {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-im__state {
  flex: 1;
  padding: var(--oa-space-lg);
}

.oa-im__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
  height: 56px;
  padding: 0 var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-im__avatar {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 50%;
}

.oa-im__name {
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-im__reconnecting {
  margin-left: auto;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}
</style>
