<script setup lang="ts">
/**
 * 通知中心（`/notifications`）。
 *
 * 契约：`docs/api/notification-center-v1.md`。本批特性决定了页面形态：
 * - **没有实时推送**：进页面拉一次列表 + 未读数，每次已读操作后回读未读数（`markRead`）；
 * - **不做业务详情跳转**：所以通知行不可跳转，唯一的交互是「标记已读」；
 * - 读通知**不会**完成任务，通知与待办是两件事，所以这里也不放「去处理」；
 * - 404 表示通知不存在或不属于本人（契约不区分两者），提示后重拉列表把它清掉。
 *
 * 页面四态齐全：加载中 / 加载失败可重试（有旧数据时降级为顶部提示条）/ 空态（区分未读筛选）/
 * 正常列表；分页是服务端分页，切换筛选或翻页都重新请求。
 */
import { computed, onMounted, ref } from 'vue'
import {
  Alert as AAlert,
  Button as AButton,
  Empty as AEmpty,
  Pagination as APagination,
  RadioButton as ARadioButton,
  RadioGroup as ARadioGroup,
  Result as AResult,
  Skeleton as ASkeleton,
  Spin as ASpin,
  message,
} from 'ant-design-vue'
import { oaPaginationDefaults } from '../../theme'
import { useNotificationsStore } from '../../stores/notifications'
import type { NotificationItem } from '../../types/notification'
import { formatNotificationTime } from '../../utils/notification'

const store = useNotificationsStore()
const [messageApi, contextHolder] = message.useMessage()

/**
 * 筛选直接读写 store（不另存本地 ref）：登出/换账号时 store 会把 `unreadOnly` 复位，
 * 本地 ref 会与真实请求参数失配（按钮显示「未读」但请求的是全部）。
 */
const filter = computed({
  get: () => (store.unreadOnly ? 'unread' : 'all'),
  set: (value: 'all' | 'unread') => {
    void store.setUnreadOnly(value === 'unread')
  },
})

onMounted(() => {
  void store.refresh()
})

const emptyText = computed(() => (store.unreadOnly ? '没有未读通知' : '还没有收到通知'))
const summary = computed(() =>
  store.total > 0 ? `共 ${store.total} 条 · 未读 ${store.unreadCount} 条` : '',
)

async function onMarkRead(item: NotificationItem) {
  if (item.readAt) return
  const reason = await store.markRead(item.id)
  if (reason) messageApi.error(reason)
}

async function onMarkAllRead() {
  const { error, updatedCount } = await store.markAllRead()
  if (error) {
    messageApi.error(error)
    return
  }
  messageApi.success(updatedCount > 0 ? `已将 ${updatedCount} 条通知标记为已读` : '没有未读通知')
}

function onPageChange(page: number) {
  void store.goToPage(page)
}
</script>

<template>
  <section class="oa-notice-center">
    <context-holder />

    <div class="oa-notice-center__panel">
      <!-- 工具栏：筛选 + 本区域唯一的主按钮（全部已读） -->
      <header class="oa-notice-center__bar">
        <a-radio-group v-model:value="filter" button-style="solid">
          <a-radio-button value="all">全部</a-radio-button>
          <a-radio-button value="unread">未读</a-radio-button>
        </a-radio-group>
        <span class="oa-notice-center__summary">{{ summary }}</span>
        <a-button
          type="primary"
          class="oa-notice-center__read-all"
          :disabled="store.unreadCount === 0"
          :loading="store.readAllLoading"
          @click="onMarkAllRead"
        >
          全部已读
        </a-button>
      </header>

      <!-- 有旧数据时刷新失败：降级成提示条，不把已有内容换成一个错误页 -->
      <a-alert
        v-if="store.listError && store.hasItems"
        class="oa-notice-center__stale"
        type="warning"
        show-icon
        :message="`列表刷新失败：${store.listError}`"
        description="下面显示的是上一次成功加载的内容。"
      />

      <div class="oa-notice-center__body">
        <a-skeleton v-if="store.listLoading && !store.hasItems" active :paragraph="{ rows: 6 }" />

        <a-result
          v-else-if="store.listError && !store.hasItems"
          status="error"
          title="通知加载失败"
          :sub-title="`${store.listError}。请检查网络后重试。`"
        >
          <template #extra><a-button type="primary" @click="store.refresh()">重试</a-button></template>
        </a-result>

        <a-empty v-else-if="store.isEmpty" :description="emptyText" />

        <a-spin v-else :spinning="store.listLoading">
          <ul class="oa-notice-list">
            <li
              v-for="item in store.items"
              :key="item.id"
              class="oa-notice-row"
              :class="{ 'oa-notice-row--unread': !item.readAt }"
              @click="onMarkRead(item)"
            >
              <span class="oa-notice-row__dot" aria-hidden="true" />
              <div class="oa-notice-row__main">
                <div class="oa-notice-row__head">
                  <span class="oa-notice-row__title">{{ item.title }}</span>
                  <span class="oa-notice-row__time">{{ formatNotificationTime(item.createdAt) }}</span>
                </div>
                <p class="oa-notice-row__body">{{ item.body }}</p>
              </div>
              <span v-if="item.readAt" class="oa-notice-row__state">已读</span>
              <a-button
                v-else
                type="link"
                size="small"
                class="oa-notice-row__action"
                :loading="store.markingId === item.id"
                :aria-label="`标为已读：${item.title}`"
                @click.stop="onMarkRead(item)"
              >
                标为已读
              </a-button>
            </li>
          </ul>
        </a-spin>
      </div>

      <footer v-if="store.total > store.size" class="oa-notice-center__pager">
        <a-pagination
          v-bind="oaPaginationDefaults"
          :show-size-changer="false"
          :current="store.page"
          :page-size="store.size"
          :total="store.total"
          @change="onPageChange"
        />
      </footer>
    </div>
  </section>
</template>

<style scoped>
.oa-notice-center {
  display: flex;
  flex: 1;
  min-height: 0;
}

.oa-notice-center__panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-notice-center__bar {
  display: flex;
  align-items: center;
  gap: var(--oa-space);
  flex: none;
  padding: 14px var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-notice-center__summary {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-notice-center__read-all {
  margin-left: auto;
}

.oa-notice-center__stale {
  flex: none;
  margin: var(--oa-space-sm) var(--oa-space-lg) 0;
}

/* 列表区自己滚：工具栏与分页固定 */
.oa-notice-center__body {
  flex: 1;
  min-height: 0;
  padding: var(--oa-space-sm) var(--oa-space-lg) var(--oa-space);
  overflow: auto;
}

.oa-notice-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.oa-notice-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 10px;
  border-radius: var(--oa-radius);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-notice-row:last-child {
  border-bottom: none;
}

.oa-notice-row--unread {
  cursor: pointer;
  background: var(--oa-primary-soft);
}

.oa-notice-row--unread:hover {
  background: var(--oa-bg-muted);
}

/* 未读小圆点：已读行保留占位，避免两行文字错位 */
.oa-notice-row__dot {
  flex: none;
  width: 8px;
  height: 8px;
  margin-top: 7px;
  background: transparent;
  border-radius: 50%;
}

.oa-notice-row--unread .oa-notice-row__dot {
  background: var(--oa-semantic-error);
}

.oa-notice-row__main {
  flex: 1;
  min-width: 0;
}

.oa-notice-row__head {
  display: flex;
  align-items: baseline;
  gap: var(--oa-space-sm);
}

.oa-notice-row__title {
  font-size: var(--oa-font-small);
  color: var(--oa-text-strong);
}

.oa-notice-row--unread .oa-notice-row__title {
  font-weight: 600;
}

.oa-notice-row__time {
  margin-left: auto;
  flex: none;
  font-size: var(--oa-font-micro);
  color: var(--oa-text-quaternary);
}

.oa-notice-row__body {
  margin: 4px 0 0;
  font-size: var(--oa-font-caption);
  line-height: 1.6;
  color: var(--oa-text-secondary);
}

.oa-notice-row__state {
  flex: none;
  font-size: var(--oa-font-micro);
  color: var(--oa-text-quaternary);
}

.oa-notice-row__action {
  flex: none;
}

.oa-notice-center__pager {
  display: flex;
  justify-content: center;
  flex: none;
  padding: var(--oa-space-sm) var(--oa-space-lg) var(--oa-space);
  border-top: 1px solid var(--oa-border-light);
}
</style>
