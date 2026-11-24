<script setup lang="ts">
/**
 * 工作台（一级页面，路由 `/dashboard`，仅登录用户可见）。
 *
 * ## 排版依据
 * 严格按 `design-mockups/dashboard-v2.html` 的顺序落地：
 * 我的工作台 hero → 快捷入口（4 个等宽卡片）→ 待办事项 → 考勤信息 + 我的消息。
 * 用户已确认**不保留**顶部统计卡与「我的日程」面板，所以本页没有 `.oa-stat` 节点。
 *
 * ## 数据来源与页面四态（本页特殊之处，改动前请先读）
 * **「待办事项」与「我的消息」都是真实数据**：
 * - 待办事项：七个业务来源的「待我审批」经 `utils/approval-sources.ts` 取数归并（与审批中心同一套口径），
 *   只显示全局最新 5 条，标题里给七来源的总条数；单个来源失败时如实提示「可能不完整」；
 * - 我的消息：`GET /v1/notifications`（`getNotifications({ page: 1, size: 3 })`）。
 * 真实接口带来一个约束：e2e 里**必须**替身这两个接口，否则未被拦截的请求会打到真实后端并返回 401，
 * 触发全局登出、破坏其它用例（见 `tests/e2e/dashboard.spec.ts` 的 `test.beforeEach`）。
 *
 * **仅「考勤信息」仍是演示数据**（打卡与排班的后端接口尚未提供），因此页面顶部保留
 * `<OaDemoNotice />`，其文案已收窄到只说明考勤 —— 产品要求演示数据不得冒充真实业务数据。
 *
 * 由此决定 `frontend/AGENTS.md` 第 6 节四态在本页的落地方式：
 * - **加载中**：待办卡用 `todosLoading`、消息卡用 `messagesLoading` 各自渲染，互不影响。
 * - **异常**：两张卡各自失败各自提示原因 + 「重试」，不吞错、不用 `console.log`。
 * - **空数据**：待办 / 消息按接口返回渲染 `<a-empty>`（待办还区分「部分来源失败」）。
 *   加载中与空态互斥（先判 loading，再判空）。考勤为 `null` 时空态。
 * - **权限不足**：路由 `meta.requiresAuth` 由守卫保证登录可见；待办与通知都只返回当前
 *   登录账号的数据（办理人 / 接收人取自会话），页面内没有需要按角色隐藏的危险操作，因此不额外渲染权限提示。
 */
import { computed, onMounted, ref } from 'vue'
import type { Component } from 'vue'
import { useRouter } from 'vue-router'
import {
  AuditOutlined,
  BellOutlined,
  CarryOutOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  UnorderedListOutlined,
  UserOutlined,
} from '@ant-design/icons-vue'
import OaDemoNotice from '../../components/OaDemoNotice.vue'
import OaShortcutCard from '../../components/OaShortcutCard.vue'
import { getNotifications } from '../../api/notifications'
import { ApiError } from '../../api/http'
import type { NotificationItem } from '../../types/notification'
import { formatNotificationTime } from '../../utils/notification'
import { approvalRowSubject } from '../../utils/approval-merge'
import type { ApprovalRow } from '../../utils/approval-merge'
import { fetchPendingApprovalTodos } from '../../utils/approval-sources'
import { wireToDisplay } from '../../utils/leave'
import { approvalStatusOf } from '../../theme'

const router = useRouter()

/* ---------------------------------------------------------------------------
 * 待办事项（**真实接口**：七个业务来源的「待我审批」归并）
 * ------------------------------------------------------------------------- */

/**
 * 卡片只显示全局最新 5 条（跨业务归并后的前 5 条），另显示七来源的待办总数。
 * 取数与归并口径与审批中心**共用** `utils/approval-sources.ts`：
 * 同一套七分支若在这里再写一遍，新增业务时必然漏改一处。
 */
const TODO_PAGE_SIZE = 5

const todoRows = ref<ApprovalRow[]>([])
const todoTotal = ref(0)
/** 取数失败的业务来源数：>0 时如实说明「可能不完整」，不静默当成「没有待办」 */
const todoFailed = ref(0)
const todosLoading = ref(false)
const todosError = ref('')

const todosErrorText = computed(() =>
  todosError.value ? `待办加载失败：${todosError.value}。请检查网络后点击「重试」。` : '',
)
const todosPartialText = computed(() =>
  todoFailed.value > 0 ? `有 ${todoFailed.value} 个业务来源未取到，下面列出的待办可能不完整。` : '',
)

/** 取跨业务待办前 N 条。失败不吞错：原因留在卡片里，由用户点「重试」重跑 */
async function loadTodos() {
  todosLoading.value = true
  todosError.value = ''
  try {
    const result = await fetchPendingApprovalTodos(TODO_PAGE_SIZE)
    todoRows.value = result.rows
    todoTotal.value = result.total
    todoFailed.value = result.failed
  } catch (error) {
    todoRows.value = []
    todoTotal.value = 0
    todoFailed.value = 0
    todosError.value = error instanceof ApiError ? error.message : '请求失败，请稍后重试'
  } finally {
    todosLoading.value = false
  }
}

/** 行的摘要：只用归一化行里**真实存在**的字段，没有就明确留空（不编造行程或金额） */
function todoSummary(row: ApprovalRow): string {
  const parts: string[] = []
  if (row.startTime && row.endTime) parts.push(`${wireToDisplay(row.startTime)} ~ ${wireToDisplay(row.endTime)}`)
  if (row.reason) parts.push(row.reason)
  for (const field of row.extraFields ?? []) parts.push(`${field.label} ${field.value}`)
  return parts.join(' · ')
}

interface AttendanceRecord {
  /** 今日考勤状态，例如「正常」 */
  status: string
  /** 上班打卡时间；空字符串表示尚未打卡，按设计稿弱化显示 */
  checkInAt: string
  /** 下班打卡时间；空字符串表示尚未打卡 */
  checkOutAt: string
  /** 本月出勤天数 */
  attendanceDays: number
  /** 本月汇总说明 */
  summary: string
}

/** 未打卡的占位文案：与「有打卡时间」用同一格展示，靠颜色区分已/未打卡 */
const NOT_CHECKED_IN = '未打卡'

/** 演示数据：今日考勤；为 null 表示暂无考勤记录，页面渲染空态 */
const demoAttendance: AttendanceRecord | null = {
  status: '正常',
  checkInAt: '08:52',
  checkOutAt: '',
  attendanceDays: 12,
  summary: '本月迟到 0 次、请假 1 天、加班 6 小时。',
}

/* ---------------------------------------------------------------------------
 * 我的消息（真实接口，不是演示数据）
 * ------------------------------------------------------------------------- */

/**
 * 卡片只显示最新 3 条，且**不接用 `useNotificationsStore`**：
 * store 里的 page / size / unreadOnly 属于通知中心页面的分页与筛选状态，
 * 卡片跟着它走会互相串（在卡片上翻页会把通知中心的筛选也改掉）。
 * 契约本批不提供业务详情跳转，所以通知行不可点击，唯一入口是卡片右上角「全部消息 →」。
 */
const MESSAGE_PAGE_SIZE = 3

const messages = ref<NotificationItem[]>([])
const messagesLoading = ref(false)
const messagesError = ref('')

/** 卡片内的失败提示：说清哪一步失败 + 用户能做什么 */
const messagesErrorText = computed(() =>
  messagesError.value ? `消息加载失败：${messagesError.value}。请检查网络后点击「重试」。` : '',
)

/**
 * 取最新 3 条通知。失败不吞错：把原因留在卡片里，由用户点「重试」重跑本函数。
 * 重新加载时先清空错误与旧内容，避免失败后还留着上一次的列表冒充新数据。
 */
async function loadMessages() {
  messagesLoading.value = true
  messagesError.value = ''
  try {
    const result = await getNotifications({ page: 1, size: MESSAGE_PAGE_SIZE })
    messages.value = result.records
  } catch (error) {
    messages.value = []
    messagesError.value = error instanceof ApiError ? error.message : '请求失败，请稍后重试'
  } finally {
    messagesLoading.value = false
  }
}

onMounted(() => {
  void loadTodos()
  void loadMessages()
})

/* ---------------------------------------------------------------------------
 * 快捷入口
 * ------------------------------------------------------------------------- */

interface ShortcutItem {
  key: string
  name: string
  meta: string
  icon: Component
  tone: 'brand' | 'violet' | 'success' | 'warning'
  /**
   * 跳转目标。**没有目标 = 功能未开放**：卡片显示「待开放」小标、点击不跳转。
   * 「我的任务」与「写日报」已随任务协同上线（分别指向协作任务与工作日报）。
   */
  target?: string
  /** 角标数字（真实待办条数）；0 或缺省不渲染角标 */
  badgeCount?: number
}

/**
 * 快捷入口。改 computed 是因为「审批中心」的角标要显示**真实的**待办条数：
 * 数字来自 `loadTodos()` 的七来源归并结果（`todoTotal`），取数失败或部分失败时为 0，
 * 不会拿演示数字充当真实待办数。
 */
const shortcutItems = computed<ShortcutItem[]>(() => [
  {
    key: 'tasks',
    name: '我的任务',
    meta: '查看分配给我的事项',
    icon: CarryOutOutlined,
    tone: 'violet',
    target: '/collab/tasks',
  },
  {
    key: 'approvals',
    name: '审批中心',
    meta: '待我审批 · 我的申请 · 我已审批',
    icon: AuditOutlined,
    tone: 'brand',
    target: '/approvals/todo',
    badgeCount: todosError.value ? 0 : todoTotal.value,
  },
  {
    key: 'daily',
    name: '写日报',
    meta: '记录今日进展与明日计划',
    icon: FileTextOutlined,
    tone: 'success',
    target: '/collab/reports',
  },
  {
    key: 'profile',
    name: '个人中心',
    meta: '账号、组织与联系方式',
    icon: UserOutlined,
    tone: 'warning',
    target: '/profile',
  },
])

/**
 * 快捷入口点击：本项目四个入口都已接通（都有 `target`），
 * 守卫保留是为了将来新增「待开放」入口时点击不跳转、也不弹提示
 * —— 卡片上本来就有「待开放」小标说明。
 */
function onShortcutSelect(item: ShortcutItem) {
  if (!item.target) return
  void router.push(item.target)
}

/* ---------------------------------------------------------------------------
 * 跳转与提示
 * ------------------------------------------------------------------------- */

/**
 * 「全部待办 →」进**任务协同的「我的待办」**（`/collab/todos`）：
 * 那里是按来源聚合的完整待办列表，审批只是其中一个来源，
 * 所以「全部」不应该只跳到审批中心（用户已确认）。
 */
function goMyTodos() {
  void router.push('/collab/todos')
}

/** 行内「去审批」：这一行本身就是一条审批任务，仍然进审批中心的待我审批 */
function goApprovalsTodo() {
  void router.push('/approvals/todo')
}

/**
 * 「全部消息 →」进通知中心（`/notifications`）。
 * 通知中心上线后这里不再弹「消息中心尚未开发」，改成真跳转；
 * 也是「我的消息」卡片唯一的入口 —— 卡片里的通知行按契约不可跳转。
 */
function goNotifications() {
  void router.push('/notifications')
}
</script>

<template>
  <div class="dashboard">

    <OaDemoNotice text="本页「考勤信息」仍为演示数据（打卡与排班的后端接口尚未提供）；「待办事项」与「我的消息」都来自真实接口。" />

    <div class="dashboard__body">
        <section class="dashboard__shortcuts" aria-label="快捷入口">
          <OaShortcutCard
            v-for="item in shortcutItems"
            :key="item.key"
            :name="item.name"
            :meta="item.meta"
            :icon="item.icon"
            :tone="item.tone"
            :soon="!item.target"
            :badge-count="item.badgeCount ?? 0"
            @select="onShortcutSelect(item)"
          />
        </section>

        <!-- 待办事项：真实数据（七个业务来源的「待我审批」归并），行结构 = 状态/业务标签 + 标题 + 摘要 + 提交时间 + 当前节点 + 去审批 -->
        <a-card class="dash-block" :bordered="false">
          <template #title>
            <span class="dash-block__title">
              <UnorderedListOutlined class="dash-block__icon" />
              待办事项
              <span class="dash-block__hint">共 {{ todoTotal }} 项待处理</span>
            </span>
          </template>
          <template #extra>
            <a-button type="link" size="small" @click="goMyTodos">全部待办 →</a-button>
          </template>

          <!-- 四态互斥：加载中 / 失败可重试 / 有待办 / 空 -->
          <div v-if="todosLoading" class="dash-todo__state">
            <a-spin size="small" />
            <span class="dash-todo__state-text">正在加载待办…</span>
          </div>
          <div v-else-if="todosError" class="dash-todo__state">
            <a-alert type="error" show-icon :message="todosErrorText" />
            <a-button size="small" @click="loadTodos">重试</a-button>
          </div>
          <template v-else>
            <!-- 部分来源失败时如实说明，不把「取不到」当成「没有待办」 -->
            <a-alert v-if="todosPartialText" type="warning" show-icon :message="todosPartialText" class="dash-todo__partial" />
            <div v-if="todoRows.length" class="dash-todo">
              <div v-for="row in todoRows" :key="row.key" class="dash-todo__row">
                <a-tag :color="approvalStatusOf(row.status).color" class="dash-todo__type">
                  {{ row.businessLabel }}
                </a-tag>
                <div class="dash-todo__main">
                  <p class="dash-todo__title">{{ approvalRowSubject(row) }}</p>
                  <p class="dash-todo__summary">{{ todoSummary(row) }}</p>
                </div>
                <span class="dash-todo__time">{{ wireToDisplay(row.submittedAt) }} 提交</span>
                <span class="dash-todo__node">{{ row.currentNode?.nodeName || '节点未返回' }}</span>
                <a-button type="link" size="small" class="dash-todo__action" @click="goApprovalsTodo">
                  去审批
                </a-button>
              </div>
            </div>
            <a-empty v-else description="暂无待办事项" />
          </template>
        </a-card>

        <!-- 底部两栏：两张卡片必须等高，靠 grid 的 align-items: stretch 实现，不写死像素高度 -->
        <section class="dashboard__duo" aria-label="考勤与消息">
          <a-card class="dash-block" :bordered="false">
            <template #title>
              <span class="dash-block__title">
                <ClockCircleOutlined class="dash-block__icon" />
                考勤信息
                <a-tag v-if="demoAttendance" color="success" class="dash-att__status">
                  {{ demoAttendance.status }}
                </a-tag>
              </span>
            </template>

            <template v-if="demoAttendance">
              <div class="dash-att">
                <div class="dash-att__cell">
                  <div class="dash-att__label">上班打卡</div>
                  <div
                    class="dash-att__value"
                    :class="{ 'dash-att__value--muted': !demoAttendance.checkInAt }"
                  >
                    {{ demoAttendance.checkInAt || NOT_CHECKED_IN }}
                  </div>
                </div>
                <div class="dash-att__cell">
                  <div class="dash-att__label">下班打卡</div>
                  <div
                    class="dash-att__value"
                    :class="{ 'dash-att__value--muted': !demoAttendance.checkOutAt }"
                  >
                    {{ demoAttendance.checkOutAt || NOT_CHECKED_IN }}
                  </div>
                </div>
                <div class="dash-att__cell">
                  <div class="dash-att__label">本月出勤</div>
                  <div class="dash-att__value">{{ demoAttendance.attendanceDays }} 天</div>
                </div>
              </div>
              <p class="dash-att__note">{{ demoAttendance.summary }}</p>
            </template>
            <a-empty v-else description="今日暂无考勤记录" />
          </a-card>

          <a-card class="dash-block" :bordered="false">
            <template #title>
              <span class="dash-block__title">
                <BellOutlined class="dash-block__icon" />
                我的消息
              </span>
            </template>
            <template #extra>
              <a-button type="link" size="small" @click="goNotifications">全部消息 →</a-button>
            </template>

            <!-- 四态互斥：加载中（骨架）→ 失败（卡内提示 + 重试）→ 空（a-empty）→ 列表 -->
            <a-skeleton v-if="messagesLoading" active :paragraph="{ rows: 3 }" />
            <a-alert
              v-else-if="messagesError"
              type="error"
              show-icon
              :message="messagesErrorText"
            >
              <template #action>
                <a-button size="small" :loading="messagesLoading" @click="loadMessages">重试</a-button>
              </template>
            </a-alert>
            <div v-else-if="messages.length" class="dash-msg">
              <div v-for="item in messages" :key="item.id" class="dash-msg__row">
                <span
                  class="dash-msg__dot"
                  :class="{ 'dash-msg__dot--read': item.readAt !== null }"
                  aria-hidden="true"
                />
                <div class="dash-msg__main">
                  <p class="dash-msg__title">{{ item.title }}</p>
                  <p class="dash-msg__summary">{{ item.body }}</p>
                </div>
                <span class="dash-msg__time">{{ formatNotificationTime(item.createdAt) }}</span>
              </div>
            </div>
            <a-empty v-else description="暂无消息" />
          </a-card>
        </section>
      </div>
  </div>
</template>

<style scoped>
/* 只做布局排布；颜色 / 字号 / 圆角一律取 src/theme 的 CSS 变量 */
.dashboard {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}

.dashboard__body {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}

/* 快捷入口：4 个等宽卡片一行（设计稿 grid-template-columns: repeat(4, minmax(0, 1fr))） */
.dashboard__shortcuts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--oa-space);
}

/* 底部两栏：1 : 1.25（设计稿比例）；stretch 让两卡等高 */
.dashboard__duo {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr);
  align-items: stretch;
  gap: var(--oa-space);
}

/* ---------------------------------------------------------------- 区块卡片 */
/*
 * 三个区块用 a-card 承载（标题用 #title / 右侧链接用 #extra），
 * 但设计稿的区块标题栏没有下分割线、且比 a-card 默认值紧凑：
 * 默认标题栏 min-height 56px + 1px 下边框，正文内边距 20px，整体会比设计稿松一圈。
 * a-card 在 ant-design-vue 4.2.6 **没有组件级 token**
 * （见 docs/frontend/ant-design-vue.md 第 6.3 节），所以只能在这里用 :deep 覆盖这几个
 * 内部尺寸；颜色仍然全部走 --oa-* 令牌，没有硬编码色值。
 */
.dash-block {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
  box-shadow: var(--oa-card-shadow);
}

.dash-block :deep(.ant-card-head) {
  min-height: 0;
  margin-bottom: 0;
  padding: 18px 20px 0;
  border-bottom: 0;
}

.dash-block :deep(.ant-card-body) {
  padding: 14px 20px 18px;
}

.dash-block__title {
  display: inline-flex;
  align-items: center;
  gap: var(--oa-space-sm);
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.dash-block__icon {
  font-size: var(--oa-font-body);
  color: var(--oa-text-secondary);
}

.dash-block__hint {
  font-size: var(--oa-font-caption);
  font-weight: 400;
  color: var(--oa-text-tertiary);
}

/* ------------------------------------------------------------------ 待办事项 */
.dash-todo {
  display: flex;
  flex-direction: column;
}

/* 加载中 / 失败态：与列表互斥，垂直留白让卡片高度不跳 */
.dash-todo__state {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  padding: 18px 4px;
}

.dash-todo__state-text {
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}

/* 部分来源失败时的提示条：紧贴列表上方，不抢列表的视觉重心 */
.dash-todo__partial {
  margin-bottom: var(--oa-space-sm);
}

/* 列宽写死（标签 / 标题 / 提交时间 / 当前节点 / 操作），长标题靠省略号收敛，不被内容撑变形 */
.dash-todo__row {
  display: grid;
  grid-template-columns: 84px minmax(0, 1fr) 158px 92px 68px;
  align-items: center;
  gap: 14px;
  padding: 13px 4px;
}

.dash-todo__row + .dash-todo__row { border-top: 1px solid var(--oa-border-light); }

/* grid 子项默认拉伸，标签 / 节点片要按内容宽度收缩 */
.dash-todo__type {
  justify-self: start;
  margin: 0;
  padding: 0 6px;
  font-size: var(--oa-font-caption);
  line-height: 18px;
}

.dash-todo__main { min-width: 0; }

.dash-todo__title {
  margin: 0;
  overflow: hidden;
  font-size: var(--oa-font-body);
  color: var(--oa-text-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dash-todo__summary {
  margin: 3px 0 0;
  overflow: hidden;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dash-todo__time {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-secondary);
  font-variant-numeric: tabular-nums;
}

/* 当前节点：中性信息片，不是状态标签，所以不用 a-tag 的状态色 */
.dash-todo__node {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 6px;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-secondary);
  background: var(--oa-bg-muted);
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius-sm);
}

.dash-todo__action { justify-self: end; }

/* ---------------------------------------------------------------- 考勤信息 */
.dash-att {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--oa-space-md);
}

.dash-att__cell {
  padding: 12px 14px;
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius);
}

.dash-att__label {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.dash-att__value {
  margin-top: 6px;
  font-size: var(--oa-font-heading);
  font-weight: 600;
  color: var(--oa-text-strong);
  font-variant-numeric: tabular-nums;
}

/* 未打卡：弱化到最弱一级文字，不再用强调字重 */
.dash-att__value--muted {
  font-weight: 500;
  color: var(--oa-text-quaternary);
}

.dash-att__status {
  margin: 0;
  padding: 0 6px;
  font-size: var(--oa-font-caption);
  line-height: 18px;
}

.dash-att__note {
  margin: 14px 0 0;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

/* ------------------------------------------------------------------ 我的消息 */
.dash-msg {
  display: flex;
  flex-direction: column;
}

.dash-msg__row {
  display: flex;
  align-items: flex-start;
  gap: var(--oa-space-md);
  padding: 12px 4px;
}

.dash-msg__row + .dash-msg__row { border-top: 1px solid var(--oa-border-light); }

/* 未读 / 已读只用圆点颜色区分（设计稿没有给已读标题降级）；readAt 非空即已读 */
.dash-msg__dot {
  flex: none;
  width: 7px;
  height: 7px;
  margin-top: 7px;
  background: var(--oa-primary);
  border-radius: 50%;
}

.dash-msg__dot--read { background: var(--oa-text-quaternary); }

.dash-msg__main { min-width: 0; }

.dash-msg__title {
  margin: 0;
  font-size: var(--oa-font-small);
  color: var(--oa-text-strong);
}

.dash-msg__summary {
  margin: 3px 0 0;
  overflow: hidden;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dash-msg__time {
  flex: none;
  margin-left: auto;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-quaternary);
}

/*
 * 窄屏降级（设计基线是 1024px 以上的桌面 Web；1600px 下才会出现设计稿的四列布局）。
 * 这里只改列数，不引入第二套排版。
 */
@media (max-width: 1279px) {
  .dashboard__shortcuts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 1023px) {
  .dashboard__duo { grid-template-columns: minmax(0, 1fr); }

  /* 待办行折行：保留「标签 + 标题」两列，时间 / 节点 / 操作落到后续行 */
  .dash-todo__row { grid-template-columns: 84px minmax(0, 1fr); }
  .dash-todo__action { justify-self: start; }
}
</style>
