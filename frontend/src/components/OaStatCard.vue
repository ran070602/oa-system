<script setup lang="ts">
import type { Component } from 'vue'

/**
 * 统计卡片：图标 + 数值 + 标签，柔和底色。
 *
 * 使用场景：工作台的「今日待办 / 待审批 / 未读消息」等需要一眼看到数量的指标。
 * 数值是真实数据还是演示数据由调用方决定，卡片本身不做标注 —— 页面必须自行标注演示数据。
 */
withDefaults(
  defineProps<{
    /** 指标名称 */
    label: string
    /** 指标数值（没有数据时传 "—"） */
    value: number | string
    /** 柔和底色档位 */
    tone?: 'blue' | 'green' | 'purple'
    /** 左侧图标组件，例如 CalendarOutlined */
    icon?: Component
  }>(),
  { tone: 'blue' },
)
</script>

<template>
  <div class="oa-stat" :class="`oa-stat--${tone}`">
    <span v-if="icon" class="oa-stat__icon"><component :is="icon" /></span>
    <span class="oa-stat__body">
      <strong class="oa-stat__value">{{ value }}</strong>
      <span class="oa-stat__label">{{ label }}</span>
    </span>
  </div>
</template>

<style scoped>
.oa-stat {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  border: 1px solid transparent;
  border-radius: var(--oa-radius-lg);
}

.oa-stat--blue { background: var(--oa-tone-blue); }
.oa-stat--green { background: var(--oa-tone-green); }
.oa-stat--purple { background: var(--oa-tone-purple); }

.oa-stat__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 40px;
  height: 40px;
  font-size: 18px;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 10px;
}

.oa-stat--green .oa-stat__icon { background: var(--oa-tone-green-icon); }
.oa-stat--purple .oa-stat__icon { background: var(--oa-tone-purple-icon); }

.oa-stat__body { display: flex; flex-direction: column; gap: 2px; }

.oa-stat__value {
  font-size: var(--oa-font-display);
  font-weight: 600;
  line-height: 1.2;
  color: var(--oa-text-strong);
}

.oa-stat__label { font-size: var(--oa-font-small); color: var(--oa-text-secondary); }
</style>
