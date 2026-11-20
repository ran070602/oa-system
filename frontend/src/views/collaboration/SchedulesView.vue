<script setup lang="ts">
/**
 * 我的日程（`/collab/schedules`）：月历 + 右侧选中日清单。
 *
 * 契约（`docs/api/work-collaboration-v1.md`「我的待办与日程」）：
 * - 日历必须对**同一个日期窗口分别**请求日程与任务截止日，两者各自分页；
 *   窗口左闭右开、最长 93 天 —— 这里按「本月 1 日 → 下月 1 日」取，一个月最多 31 天；
 * - 任务截止日只是标记：不占用日程时间，也不能在这里编辑；
 * - 已取消的日程从日历消失但详情仍可读，编辑与取消都要带最新 `revision`（过期 409 后重新查询）。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { cancelSchedule, getSchedules, getTaskDeadlines } from '../../api/personal-work'
import { ApiError } from '../../api/http'
import { workTaskStatusOf } from '../../theme'
import type { Schedule, ScheduleDeadline } from '../../types/personal-work'
import {
  dateHeading,
  groupDeadlinesByDate,
  groupSchedulesByDate,
  monthGridDates,
  monthWindow,
  scheduleTimeRange,
  shiftMonth,
  sortSchedules,
  todayDate,
} from '../../utils/collaboration'
import ScheduleCalendar from './ScheduleCalendar.vue'
import ScheduleEditorModal from './ScheduleEditorModal.vue'

const [messageApi, contextHolder] = message.useMessage()

/** 日历一页最多取的条数；超过时如实提示，不做静默截断 */
const PAGE_SIZE = 100

const today = todayDate()
const parsedToday = today.split('-').map((part) => Number(part))
const year = ref(parsedToday[0] ?? 2026)
const month = ref(parsedToday[1] ?? 1)
const selectedDate = ref(today)

const schedules = ref<Schedule[]>([])
const deadlines = ref<ScheduleDeadline[]>([])
const loading = ref(false)
const loadError = ref('')
const truncated = ref(false)

const editorOpen = ref(false)
const editing = ref<Schedule | null>(null)

const dates = computed(() => monthGridDates(year.value, month.value))
const window = computed(() => monthWindow(year.value, month.value))
const schedulesByDate = computed(() => groupSchedulesByDate(schedules.value, dates.value))
const deadlinesByDate = computed(() => groupDeadlinesByDate(deadlines.value))
const daySchedules = computed(() => sortSchedules(schedules.value.filter((item) => item.startAt.slice(0, 10) === selectedDate.value)))
const dayDeadlines = computed(() => deadlinesByDate.value.get(selectedDate.value) ?? [])

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    // 两个接口各自分页，必须分别请求（不能只取其中一个就当作日历数据）
    const [schedulePage, deadlinePage] = await Promise.all([
      getSchedules(window.value, 1, PAGE_SIZE),
      getTaskDeadlines(window.value, 1, PAGE_SIZE),
    ])
    schedules.value = schedulePage.records
    deadlines.value = deadlinePage.records
    truncated.value = schedulePage.total > schedulePage.records.length || deadlinePage.total > deadlinePage.records.length
  } catch (error) {
    schedules.value = []
    deadlines.value = []
    truncated.value = false
    loadError.value = error instanceof ApiError ? error.message : '日程加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function goPrev() {
  const next = shiftMonth(year.value, month.value, -1)
  year.value = next.year
  month.value = next.month
}

function goNext() {
  const next = shiftMonth(year.value, month.value, 1)
  year.value = next.year
  month.value = next.month
}

function goToday() {
  year.value = parsedToday[0] ?? year.value
  month.value = parsedToday[1] ?? month.value
  selectedDate.value = today
}

/** 选中某天；点到上月/下月的补位格子时顺带翻月，否则那天的数据不在当前窗口里 */
function selectDate(date: string) {
  selectedDate.value = date
  const [dateYear, dateMonth] = date.split('-').map((part) => Number(part))
  if (dateYear && dateMonth && (dateYear !== year.value || dateMonth !== month.value)) {
    year.value = dateYear
    month.value = dateMonth
  }
}

function openCreate() {
  editing.value = null
  editorOpen.value = true
}

function openEdit(item: Schedule) {
  editing.value = item
  editorOpen.value = true
}

async function cancel(item: Schedule) {
  try {
    await cancelSchedule(item.id, item.revision)
    messageApi.success('日程已取消')
    await load()
  } catch (error) {
    messageApi.error(error instanceof ApiError ? error.message : '取消失败，请稍后重试')
    if (error instanceof ApiError && error.status === 409) await load()
  }
}

function onSaved() {
  void load()
}

watch([year, month], () => void load())

onMounted(load)
</script>

<template>
  <contextHolder />
  <section class="oa-schedules">
    <ScheduleCalendar
      :year="year"
      :month="month"
      :dates="dates"
      :schedules-by-date="schedulesByDate"
      :deadlines-by-date="deadlinesByDate"
      :selected-date="selectedDate"
      :today="today"
      @select="selectDate"
      @prev="goPrev"
      @next="goNext"
      @today="goToday"
    />

    <section class="oa-schedules__day">
      <header class="oa-schedules__head">
        <h2 class="oa-schedules__title">{{ dateHeading(selectedDate) }}</h2>
        <a-button type="primary" @click="openCreate">新建日程</a-button>
      </header>

      <div class="oa-schedules__body">
        <a-spin v-if="loading && schedules.length === 0" class="oa-schedules__state" />

        <a-result
          v-else-if="loadError"
          class="oa-schedules__state"
          status="error"
          title="日程加载失败"
          :sub-title="`${loadError}。请检查网络后重试。`"
        >
          <template #extra><a-button type="primary" @click="load">重试</a-button></template>
        </a-result>

        <template v-else>
          <a-alert
            v-if="truncated"
            class="oa-schedules__alert"
            type="warning"
            show-icon
            :message="`本月记录超过 ${PAGE_SIZE} 条，仅显示前 ${PAGE_SIZE} 条`"
          />

          <a-empty v-if="daySchedules.length === 0" class="oa-schedules__empty" description="这天没有日程" />

          <article v-for="item in daySchedules" :key="item.id" class="oa-schedule-item">
            <div class="oa-schedule-item__main">
              <p class="oa-schedule-item__time">{{ scheduleTimeRange(item) }}</p>
              <p class="oa-schedule-item__title">{{ item.title }}</p>
              <p v-if="item.description" class="oa-schedule-item__desc">{{ item.description }}</p>
            </div>
            <div class="oa-schedule-item__actions">
              <a-button type="link" size="small" @click="openEdit(item)">编辑</a-button>
              <a-popconfirm
                title="取消后该日程不再出现在日历里，确认取消？"
                ok-text="取消日程"
                ok-type="danger"
                cancel-text="再想想"
                @confirm="cancel(item)"
              >
                <a-button type="link" size="small" danger>取消</a-button>
              </a-popconfirm>
            </div>
          </article>

          <template v-if="dayDeadlines.length">
            <h3 class="oa-schedules__section">任务截止日</h3>
            <ul class="oa-deadlines">
              <li v-for="deadline in dayDeadlines" :key="deadline.taskId" class="oa-deadlines__item">
                <span class="oa-deadlines__title">{{ deadline.title }}</span>
                <a-tag :color="workTaskStatusOf(deadline.status).color">
                  {{ workTaskStatusOf(deadline.status).label }}
                </a-tag>
              </li>
            </ul>
          </template>

          <p class="oa-schedules__hint">本月共 {{ schedules.length }} 项日程</p>
        </template>
      </div>
    </section>

    <ScheduleEditorModal
      v-model:open="editorOpen"
      :schedule="editing"
      :default-date="selectedDate"
      @saved="onSaved"
      @stale="load"
    />
  </section>
</template>

<style scoped>
.oa-schedules {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 380px;
  gap: var(--oa-content-gap);
  flex: 1;
  min-height: 0;
}

.oa-schedules__day {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-schedules__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space-sm);
  flex: none;
  padding: var(--oa-space-sm) var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-schedules__title {
  margin: 0;
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-schedules__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--oa-space);
}

.oa-schedules__state {
  padding: var(--oa-space-lg);
}

.oa-schedules__alert {
  margin-bottom: var(--oa-space-sm);
}

.oa-schedules__empty {
  margin: var(--oa-space-lg) 0;
}

.oa-schedules__section {
  margin: var(--oa-space) 0 var(--oa-space-xs);
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-schedules__hint {
  margin: var(--oa-space) 0 0;
  font-size: var(--oa-font-micro);
  color: var(--oa-text-quaternary);
}

.oa-schedule-item {
  display: flex;
  align-items: flex-start;
  gap: var(--oa-space-sm);
  padding: 10px 12px;
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius);
}

.oa-schedule-item + .oa-schedule-item {
  margin-top: var(--oa-space-xs);
}

.oa-schedule-item__main {
  flex: 1;
  min-width: 0;
}

.oa-schedule-item__time {
  margin: 0;
  font-size: var(--oa-font-caption);
  color: var(--oa-primary);
}

.oa-schedule-item__title {
  margin: 2px 0 0;
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-schedule-item__desc {
  margin: 2px 0 0;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  white-space: pre-wrap;
}

.oa-schedule-item__actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  flex: none;
}

.oa-deadlines {
  margin: 0;
  padding: 0;
  list-style: none;
}

.oa-deadlines__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space-sm);
  padding: 6px 0;
}

.oa-deadlines__title {
  font-size: var(--oa-font-small);
  color: var(--oa-text);
}

@media (max-width: 1024px) {
  .oa-schedules {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
