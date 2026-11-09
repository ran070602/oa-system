<script setup lang="ts">
/**
 * 工作台（一级页面，路由 `/dashboard`，仅登录用户可见）。
 *
 * ## 数据来源与页面四态（本页特殊之处，改动前请先读）
 * 本页**没有任何后端接口**：全部内容取自下方「演示数据」常量，并在页面显著位置
 * 挂了 `<OaDemoNotice />` 标注 —— 产品要求演示数据不得冒充真实业务数据。
 * 由此决定 `frontend/AGENTS.md` 第 6 节四态在本页的落地方式：
 * - **加载中**：没有请求，所以 `loading` 恒为 false。仍然保留 `<a-spin>` 包裹 +
 *   局部 `loading` ref，是为了将来接入接口时只改这一处，不必重排模板结构。
 * - **异常**：没有请求，因而**不存在**失败 / 重试分支（接入接口时必须补上
 *   `a-result status="error"` + 重试入口，不要只弹一句「请求失败」）。
 * - **空数据**：日程 / 待办 / 消息列表为空（把对应常量改成 `[]`）时渲染 `<a-empty>`，
 *   考勤记录为 `null` 时同样渲染空态；演示数据非空，所以默认看到的是内容而非空态。
 * - **权限不足**：路由 `meta.requiresAuth` 由守卫保证登录可见；页面内没有
 *   需要按角色隐藏的危险操作，因此不额外渲染权限提示。
 */
import { ref } from 'vue'
import type { Component } from 'vue'
import { message } from 'ant-design-vue'
import {
  AuditOutlined,
  BellOutlined,
  CalendarOutlined,
  CheckSquareOutlined,
  ClockCircleOutlined,
} from '@ant-design/icons-vue'
import OaDemoNotice from '../../components/OaDemoNotice.vue'
import OaPageHero from '../../components/OaPageHero.vue'
import OaPanelCard from '../../components/OaPanelCard.vue'
import OaStatCard from '../../components/OaStatCard.vue'
import { useAuthStore } from '../../stores/auth'

const auth = useAuthStore()

const [messageApi, contextHolder] = message.useMessage()

/** 没有后端接口 → 恒为 false；保留此处是为了接口接入后无需调整模板 */
const loading = ref(false)

/**
 * 「查看全部」等入口：对应列表页与后端接口都还没开发，
 * 这里只给诚实的提示，不做假跳转、不假装加载成功。
 */
function onOpenFeature(feature: string) {
  messageApi.info(`${feature}尚未开发：对应的后端接口未提供`)
}

/* ---------------------------------------------------------------------------
 * 演示数据（全部写死在页面内，后端接口未提供前不接任何真实请求）
 * ------------------------------------------------------------------------- */

interface StatItem {
  key: string
  label: string
  value: number
  tone: 'blue' | 'green' | 'purple'
  icon: Component
}

/** 演示数据：顶部三张统计卡（固定值，不随页面交互变化） */
const demoStats: StatItem[] = [
  { key: 'todo', label: '今日待办', value: 5, tone: 'blue', icon: CalendarOutlined },
  { key: 'approval', label: '待审批', value: 2, tone: 'green', icon: AuditOutlined },
  { key: 'message', label: '未读消息', value: 3, tone: 'purple', icon: BellOutlined },
]

interface ScheduleItem {
  id: number
  time: string
  title: string
  place: string
}

/** 演示数据：今日日程 */
const demoSchedules: ScheduleItem[] = [
  { id: 1, time: '09:30', title: '部门例会', place: '会议室 A' },
  { id: 2, time: '11:00', title: '季度目标对齐', place: '线上会议' },
  { id: 3, time: '14:30', title: '项目评审', place: '会议室 B' },
  { id: 4, time: '16:30', title: '供应商沟通', place: '电话会议' },
]

interface TodoItem {
  id: number
  title: string
  done: boolean
}

/**
 * 演示数据：个人待办种子（5 条，与统计卡「今日待办 5」保持一致）。
 * 勾选只改本地状态，**不落库、不发请求**，刷新页面即还原。
 */
const demoTodoSeed: TodoItem[] = [
  { id: 1, title: '提交本周工作周报', done: false },
  { id: 2, title: '确认项目评审材料', done: false },
  { id: 3, title: '回复供应商报价邮件', done: false },
  { id: 4, title: '整理月度考勤异常记录', done: false },
  { id: 5, title: '更新部门值班表', done: false },
]

/** 演示数据的可交互副本：`v-model:checked` 需要可变引用，直接改常量会污染种子数据 */
const demoTodos = ref<TodoItem[]>(demoTodoSeed.map((item) => ({ ...item })))

interface AttendanceInfo {
  status: string
  checkInAt: string
  note: string
}

/** 演示数据：今日考勤；为 null 表示暂无考勤记录，页面渲染空态 */
const demoAttendance: AttendanceInfo | null = {
  status: '正常出勤',
  checkInAt: '09:02',
  note: '本月无迟到、早退记录，考勤明细以人事系统为准。',
}

interface MessageItem {
  id: number
  title: string
  summary: string
  time: string
}

/** 演示数据：最近消息（面板只展示最近两条，「未读消息 3」是未读总数） */
const demoMessages: MessageItem[] = [
  { id: 1, title: '审批结果通知', summary: '你提交的《设备采购申请》已通过。', time: '今天 10:24' },
  { id: 2, title: '系统公告', summary: 'OA 系统本周六 22:00 起例行维护，预计 2 小时。', time: '昨天 17:40' },
]
</script>

<template>
  <contextHolder />

  <div class="dashboard">
    <!-- 副标题文案被 e2e 精确断言（"技术部员工，欢迎回来。"），文字与节点结构不可改 -->
    <OaPageHero title="我的工作台" :subtitle="`${auth.currentUser?.name ?? ''}，欢迎回来。`" />

    <OaDemoNotice />

    <a-spin :spinning="loading">
      <div class="dashboard__body">
        <section class="dashboard__stats" aria-label="工作台统计">
          <OaStatCard
            v-for="item in demoStats"
            :key="item.key"
            :label="item.label"
            :value="item.value"
            :tone="item.tone"
            :icon="item.icon"
          />
        </section>

        <section class="dashboard__panels" aria-label="工作台面板">
          <OaPanelCard title="我的日程">
            <template #icon><CalendarOutlined /></template>
            <template #extra>
              <a-button type="link" size="small" @click="onOpenFeature('我的日程列表')">查看全部</a-button>
            </template>

            <ul v-if="demoSchedules.length" class="dash-schedule">
              <li v-for="item in demoSchedules" :key="item.id" class="dash-schedule__item">
                <span class="dash-schedule__time">{{ item.time }}</span>
                <span class="dash-schedule__title">{{ item.title }}</span>
                <span class="dash-schedule__place">{{ item.place }}</span>
              </li>
            </ul>
            <a-empty v-else description="今日暂无日程" />
          </OaPanelCard>

          <OaPanelCard title="个人待办">
            <template #icon><CheckSquareOutlined /></template>

            <ul v-if="demoTodos.length" class="dash-todo">
              <li v-for="item in demoTodos" :key="item.id">
                <a-checkbox v-model:checked="item.done">
                  <span :class="{ 'dash-todo__title--done': item.done }">{{ item.title }}</span>
                </a-checkbox>
              </li>
            </ul>
            <a-empty v-else description="暂无待办事项" />
          </OaPanelCard>

          <OaPanelCard title="考勤信息">
            <template #icon><ClockCircleOutlined /></template>

            <template v-if="demoAttendance">
              <p class="dash-attendance__line">
                <a-tag color="success">{{ demoAttendance.status }}</a-tag>
                <span>上班打卡 {{ demoAttendance.checkInAt }}</span>
              </p>
              <p class="dash-attendance__note">{{ demoAttendance.note }}</p>
            </template>
            <a-empty v-else description="今日暂无考勤记录" />
          </OaPanelCard>

          <OaPanelCard title="我的消息">
            <template #icon><BellOutlined /></template>
            <template #extra>
              <a-button type="link" size="small" @click="onOpenFeature('消息中心')">查看全部</a-button>
            </template>

            <ul v-if="demoMessages.length" class="dash-messages">
              <li v-for="item in demoMessages" :key="item.id" class="dash-messages__item">
                <div class="dash-messages__main">
                  <span class="dash-messages__title">{{ item.title }}</span>
                  <p class="dash-messages__summary">{{ item.summary }}</p>
                </div>
                <span class="dash-messages__time">{{ item.time }}</span>
              </li>
            </ul>
            <a-empty v-else description="暂无消息" />
          </OaPanelCard>
        </section>
      </div>
    </a-spin>
  </div>
</template>

<style scoped>
/* 只做布局排布；颜色 / 圆角 / 间距一律取 src/theme 的 CSS 变量 */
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

.dashboard__stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--oa-space);
}

.dashboard__panels {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--oa-space);
}

/* ---- 我的日程 ---- */
.dash-schedule {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-sm);
  margin: 0;
  padding: 0;
  list-style: none;
}

.dash-schedule__item {
  display: flex;
  align-items: baseline;
  gap: var(--oa-space-sm);
}

.dash-schedule__time {
  flex: none;
  font-size: 13px;
  font-weight: 600;
  color: var(--oa-primary);
  font-variant-numeric: tabular-nums;
}

.dash-schedule__title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  font-size: 13px;
  color: var(--oa-text-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dash-schedule__place {
  flex: none;
  font-size: 12px;
  color: var(--oa-text-tertiary);
}

/* ---- 个人待办 ---- */
.dash-todo {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-sm);
  margin: 0;
  padding: 0;
  font-size: 13px;
  color: var(--oa-text);
  list-style: none;
}

.dash-todo__title--done {
  color: var(--oa-text-tertiary);
  text-decoration: line-through;
}

/* ---- 考勤信息 ---- */
.dash-attendance__line {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  margin: 0;
  font-size: 13px;
  color: var(--oa-text);
}

.dash-attendance__note {
  margin: var(--oa-space-sm) 0 0;
  font-size: 12px;
  color: var(--oa-text-secondary);
}

/* ---- 我的消息 ---- */
.dash-messages {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-sm);
  margin: 0;
  padding: 0;
  list-style: none;
}

.dash-messages__item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--oa-space-sm);
}

.dash-messages__main {
  min-width: 0;
}

.dash-messages__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--oa-text-strong);
}

.dash-messages__summary {
  /* 只用 css-variables.ts 里真实存在的间距变量（-xs / -md / -xl 目前没有映射） */
  margin: var(--oa-space-sm) 0 0;
  overflow: hidden;
  font-size: 12px;
  color: var(--oa-text-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dash-messages__time {
  flex: none;
  font-size: 12px;
  color: var(--oa-text-tertiary);
}

/* 窄屏（< 1024px，低于设计基线）降为单列，避免统计卡与面板被挤变形 */
@media (max-width: 1023px) {
  .dashboard__stats,
  .dashboard__panels {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
