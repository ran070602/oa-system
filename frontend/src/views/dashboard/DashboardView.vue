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
 * 本页**没有任何后端接口**：全部内容取自下方「演示数据」常量，并在页面显著位置
 * 挂了 `<OaDemoNotice />` 标注 —— 产品要求演示数据不得冒充真实业务数据。
 * 这里不接真实接口还有一个具体原因：Mock 模式下未被拦截的请求会打到真实后端并返回
 * 401，触发全局登出、破坏其它 e2e 用例。
 * 由此决定 `frontend/AGENTS.md` 第 6 节四态在本页的落地方式：
 * - **加载中**：没有请求，所以 `loading` 恒为 false。仍然保留 `<a-spin>` 包裹 +
 *   局部 `loading` ref，是为了将来接入接口时只改这一处，不必重排模板结构。
 * - **异常**：没有请求，因而**不存在**失败 / 重试分支（接入接口时必须补上
 *   `a-result status="error"` + 重试入口，不要只弹一句「请求失败」）。
 * - **空数据**：待办 / 消息列表为空（把对应常量改成 `[]`）时渲染 `<a-empty>`，
 *   考勤记录为 `null` 时同样渲染空态；演示数据非空，所以默认看到的是内容而非空态。
 * - **权限不足**：路由 `meta.requiresAuth` 由守卫保证登录可见；页面内没有
 *   需要按角色隐藏的危险操作，因此不额外渲染权限提示。
 */
import { ref } from 'vue'
import type { Component } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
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
import OaPageHero from '../../components/OaPageHero.vue'
import OaShortcutCard from '../../components/OaShortcutCard.vue'
import { useAuthStore } from '../../stores/auth'

const auth = useAuthStore()
const router = useRouter()

const [messageApi, contextHolder] = message.useMessage()

/** 没有后端接口 → 恒为 false；保留此处是为了接口接入后无需调整模板 */
const loading = ref(false)

/* ---------------------------------------------------------------------------
 * 演示数据（全部写死在页面内，后端接口未提供前不接任何真实请求）
 * ------------------------------------------------------------------------- */

/** 待办业务类型的色档：取 Ant Design Vue 的预设状态色，其色值即主题语义色 */
type TodoTagColor = 'warning' | 'processing' | 'default'

interface TodoApproval {
  id: number
  /** 业务类型，同时作为行首标签文案 */
  type: string
  tagColor: TodoTagColor
  /** 标题：申请人 + 事由 / 行程摘要 */
  title: string
  /** 摘要：时间区间、金额、凭证数等 */
  summary: string
  /** 提交时间（含「提交」字样，与设计稿一致） */
  submittedAt: string
  /** 当前审批节点 */
  node: string
}

/** 演示数据：待我审批的待办（3 条，与「审批中心」入口角标共用同一份数据） */
const demoTodos: TodoApproval[] = [
  {
    id: 1,
    type: '请假',
    tagColor: 'warning',
    title: '陈明 · 年假 · 2026-11-18 09:00 ~ 11-21 18:00',
    summary: '赴上海参加客户现场需求评审，需请假 3 天 9 小时',
    submittedAt: '2026-11-16 10:24 提交',
    node: '一级审批',
  },
  {
    id: 2,
    type: '出差',
    tagColor: 'processing',
    title: '林工 · 客户拜访 · 上海 → 杭州',
    summary: '2026-11-20 09:00 ~ 11-22 18:00 · 预计金额 ¥2,400.00',
    submittedAt: '2026-11-16 09:12 提交',
    node: '一级审批',
  },
  {
    id: 3,
    type: '差旅报销',
    tagColor: 'default',
    title: '王芳 · 项目实施 · 2026-11-02 09:00 ~ 11-05 18:00',
    summary: '报销金额 ¥1,666.50 · 凭证 3 个',
    submittedAt: '2026-11-15 17:40 提交',
    node: '一级审批',
  },
]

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

interface MessageItem {
  id: number
  title: string
  summary: string
  time: string
  /** 已读 / 未读：设计稿用蓝点表示未读、灰点表示已读 */
  read: boolean
}

/** 演示数据：最近消息 */
const demoMessages: MessageItem[] = [
  {
    id: 1,
    title: '你有一条新的待审批',
    summary: '陈明提交的年假申请等待你的一级审批。',
    time: '10 分钟前',
    read: false,
  },
  {
    id: 2,
    title: '出差申请已通过',
    summary: '你 11-20 的客户拜访申请已完成二级审批。',
    time: '2 小时前',
    read: false,
  },
  {
    id: 3,
    title: '报销单需要补充凭证',
    summary: '财务提示：住宿发票缺少行程单，请在 3 个工作日内补齐。',
    time: '昨天',
    read: true,
  },
]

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
   * 「我的任务」「写日报」属于这一类：后端接口与页面都还没有。
   */
  target?: string
  /** 待办角标数字；0 表示没有待办，角标不渲染 */
  badgeCount?: number
}

/**
 * 待办条数同时用于「审批中心」角标和「待办事项」标题里的合计，
 * 两者必须一致，所以从同一份演示数据推导，不写死两个数字。
 */
const shortcutItems: ShortcutItem[] = [
  {
    key: 'tasks',
    name: '我的任务',
    meta: '查看分配给我的事项',
    icon: CarryOutOutlined,
    tone: 'violet',
  },
  {
    key: 'approvals',
    name: '审批中心',
    meta: '待我审批 · 我的申请 · 我已审批',
    icon: AuditOutlined,
    tone: 'brand',
    target: '/approvals/todo',
    badgeCount: demoTodos.length,
  },
  {
    key: 'daily',
    name: '写日报',
    meta: '记录今日进展与明日计划',
    icon: FileTextOutlined,
    tone: 'success',
  },
  {
    key: 'profile',
    name: '个人中心',
    meta: '账号、组织与联系方式',
    icon: UserOutlined,
    tone: 'warning',
    target: '/profile',
  },
]

/**
 * 快捷入口点击：没有跳转目标的入口（「待开放」）保持原地不动，
 * 也不弹「尚未开发」的提示 —— 卡片上已经有「待开放」小标说明了。
 */
function onShortcutSelect(item: ShortcutItem) {
  if (!item.target) return
  void router.push(item.target)
}

/* ---------------------------------------------------------------------------
 * 跳转与提示
 * ------------------------------------------------------------------------- */

function goApprovalsTodo() {
  void router.push('/approvals/todo')
}

/**
 * 「全部消息 →」：消息中心的后端接口与页面都还没开发，
 * 这里只给诚实的提示，不做假跳转、不假装加载成功。
 */
function onMessagesUnavailable() {
  messageApi.info('消息中心尚未开发：对应的后端接口未提供')
}
</script>

<template>
  <contextHolder />

  <div class="dashboard">
    <!-- 副标题文案被 e2e 精确断言（"技术部员工，欢迎回来。"），文字与节点结构不可改 -->
    <OaPageHero title="我的工作台" :subtitle="`${auth.currentUser?.name ?? ''}，欢迎回来。`" />

    <OaDemoNotice />

    <a-spin :spinning="loading">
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
            :badge-count="item.badgeCount"
            @select="onShortcutSelect(item)"
          />
        </section>

        <!-- 待办事项：行结构 = 业务类型标签 + 标题/摘要 + 提交时间 + 当前节点 + 去审批 -->
        <a-card class="dash-block" :bordered="false">
          <template #title>
            <span class="dash-block__title">
              <UnorderedListOutlined class="dash-block__icon" />
              待办事项
              <span class="dash-block__hint">共 {{ demoTodos.length }} 项待处理</span>
            </span>
          </template>
          <template #extra>
            <a-button type="link" size="small" @click="goApprovalsTodo">全部待办 →</a-button>
          </template>

          <div v-if="demoTodos.length" class="dash-todo">
            <div v-for="item in demoTodos" :key="item.id" class="dash-todo__row">
              <a-tag :color="item.tagColor" class="dash-todo__type">{{ item.type }}</a-tag>
              <div class="dash-todo__main">
                <p class="dash-todo__title">{{ item.title }}</p>
                <p class="dash-todo__summary">{{ item.summary }}</p>
              </div>
              <span class="dash-todo__time">{{ item.submittedAt }}</span>
              <span class="dash-todo__node">{{ item.node }}</span>
              <a-button type="link" size="small" class="dash-todo__action" @click="goApprovalsTodo">
                去审批
              </a-button>
            </div>
          </div>
          <a-empty v-else description="暂无待办事项" />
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
              <a-button type="link" size="small" @click="onMessagesUnavailable">全部消息 →</a-button>
            </template>

            <div v-if="demoMessages.length" class="dash-msg">
              <div v-for="item in demoMessages" :key="item.id" class="dash-msg__row">
                <span
                  class="dash-msg__dot"
                  :class="{ 'dash-msg__dot--read': item.read }"
                  aria-hidden="true"
                />
                <div class="dash-msg__main">
                  <p class="dash-msg__title">{{ item.title }}</p>
                  <p class="dash-msg__summary">{{ item.summary }}</p>
                </div>
                <span class="dash-msg__time">{{ item.time }}</span>
              </div>
            </div>
            <a-empty v-else description="暂无消息" />
          </a-card>
        </section>
      </div>
    </a-spin>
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

/* 未读 / 已读只用圆点颜色区分（设计稿没有给已读标题降级） */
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
