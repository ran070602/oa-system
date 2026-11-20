<script setup lang="ts">
/**
 * 月历（我的日程左栏）。
 *
 * 只负责排布与展示：窗口日期、按日期聚合好的日程与截止日标记都由父组件算好传进来，
 * 这样「一次请求一个月的窗口」这条契约只在一个地方实现。
 *
 * 两类标记视觉上分开：日程是主色 chip，**任务截止日是橙色 ⚑ chip**
 * （它来自 `/schedules/task-deadlines`，不占用日程时间，也不可在这里编辑）。
 */
import { CalendarOutlined, LeftOutlined, RightOutlined } from '@ant-design/icons-vue'
import type { Schedule, ScheduleDeadline } from '../../types/personal-work'
import { dayOfMonth, isSameMonth, scheduleTimeRange } from '../../utils/collaboration'

const props = defineProps<{
  year: number
  month: number
  /** 42 个日期（周一开头，含上下月补位） */
  dates: string[]
  schedulesByDate: Map<string, Schedule[]>
  deadlinesByDate: Map<string, ScheduleDeadline[]>
  selectedDate: string
  today: string
}>()

const emit = defineEmits<{
  select: [date: string]
  prev: []
  next: []
  today: []
}>()

const weekdays = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

function schedulesOf(date: string): Schedule[] {
  return props.schedulesByDate.get(date) ?? []
}

function deadlinesOf(date: string): ScheduleDeadline[] {
  return props.deadlinesByDate.get(date) ?? []
}
</script>

<template>
  <section class="oa-cal">
    <header class="oa-cal__head">
      <h2 class="oa-cal__title">{{ year }} 年 {{ month }} 月</h2>
      <a-button-group size="small">
        <a-button aria-label="上个月" @click="emit('prev')"><template #icon><LeftOutlined /></template></a-button>
        <a-button @click="emit('today')"><template #icon><CalendarOutlined /></template>今天</a-button>
        <a-button aria-label="下个月" @click="emit('next')"><template #icon><RightOutlined /></template></a-button>
      </a-button-group>
    </header>

    <div class="oa-cal__week">
      <span v-for="label in weekdays" :key="label">{{ label }}</span>
    </div>

    <div class="oa-cal__grid">
      <button
        v-for="date in dates"
        :key="date"
        type="button"
        class="oa-cal__cell"
        :class="{
          'oa-cal__cell--out': !isSameMonth(date, props.year, props.month),
          'oa-cal__cell--today': date === today,
          'oa-cal__cell--on': date === selectedDate,
        }"
        @click="emit('select', date)"
      >
        <span class="oa-cal__date">{{ dayOfMonth(date) }}</span>

        <span v-for="item in schedulesOf(date)" :key="item.id" class="oa-cal__chip" :title="item.title">
          {{ scheduleTimeRange(item).slice(0, 5) }} {{ item.title }}
        </span>

        <span
          v-for="deadline in deadlinesOf(date)"
          :key="deadline.taskId"
          class="oa-cal__chip oa-cal__chip--deadline"
          :title="`任务截止：${deadline.title}`"
        >
          ⚑ {{ deadline.title }}
        </span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.oa-cal {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-cal__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space);
  flex: none;
  padding: var(--oa-space-sm) var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-cal__title {
  margin: 0;
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-cal__week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  flex: none;
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-cal__week span {
  padding: 6px 10px;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-cal__grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  grid-template-rows: repeat(6, minmax(0, 1fr));
  flex: 1;
  min-height: 0;
}

.oa-cal__cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 5px 7px;
  overflow: hidden;
  text-align: left;
  background: none;
  border: none;
  border-right: 1px solid var(--oa-border-light);
  border-bottom: 1px solid var(--oa-border-light);
  cursor: pointer;
}

.oa-cal__cell:hover {
  background: var(--oa-bg-muted);
}

.oa-cal__cell--out .oa-cal__date {
  color: var(--oa-text-quaternary);
}

.oa-cal__cell--today {
  background: var(--oa-primary-soft);
}

.oa-cal__cell--today .oa-cal__date {
  font-weight: 600;
  color: var(--oa-primary);
}

.oa-cal__cell--on {
  box-shadow: inset 0 0 0 2px var(--oa-primary-border);
}

.oa-cal__date {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-secondary);
}

.oa-cal__chip {
  overflow: hidden;
  padding: 1px 5px;
  font-size: var(--oa-font-micro);
  line-height: 16px;
  color: var(--oa-primary-active);
  text-overflow: ellipsis;
  white-space: nowrap;
  background: var(--oa-primary-soft);
  border-radius: var(--oa-radius-xs);
}

.oa-cal__chip--deadline {
  color: var(--oa-semantic-warning);
  background: var(--oa-semantic-warning-soft);
}
</style>
