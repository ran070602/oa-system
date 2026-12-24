<script setup lang="ts">
import type { Component } from 'vue'

/**
 * 快捷入口卡片（工作台「快捷入口」一行四张）。
 *
 * 为什么抽成独立组件：四个入口的骨架（图标底 + 名称 + 说明 + 可选角标）完全一致，
 * 只有图标底色档位、「待开放」标记和角标数字不同。内联在工作台里写四遍，
 * 会让「未开放的入口长什么样、能不能点」这件事散落在四处，改一次要改四个地方。
 *
 * 点击行为交给调用方：本组件只 emit `select`。没有跳转目标的入口（「待开放」）
 * 由调用方不处理该事件即可 —— 卡片本身仍然可点击，只是不发生路由跳转。
 */
interface Props {
  /** 入口名称。工作台 e2e 对这四个名称做精确断言，不要改文案 */
  name: string
  /** 名称下方的一行说明 */
  meta: string
  /** 图标组件（来自 `@ant-design/icons-vue`） */
  icon: Component
  /** 图标底色档位 */
  tone: 'brand' | 'violet' | 'success' | 'warning'
  /** 功能尚未开放：名称后显示淡色「待开放」小标 */
  soon?: boolean
  /** 待办角标数字；为 0（或不传）时按设计稿不渲染角标 */
  badgeCount?: number
}

withDefaults(defineProps<Props>(), {
  soon: false,
  badgeCount: 0,
})

const emit = defineEmits<{ (event: 'select'): void }>()
</script>

<template>
  <!--
    根节点刻意用 div 而不是 button：待开放入口不能做成 disabled 控件 —— 那样点击会被
    浏览器拦下，自动化测试也会因为元素「不可用」而超时。这里改为普通容器，
    只对真正有跳转目标的入口开放键盘可达性（role/tabindex）。
  -->
  <div
    class="oa-shortcut"
    :class="`oa-shortcut--${tone}`"
    :role="soon ? undefined : 'link'"
    :tabindex="soon ? undefined : 0"
    @click="emit('select')"
    @keydown.enter.prevent="emit('select')"
    @keydown.space.prevent="emit('select')"
  >
    <span class="oa-shortcut__icon"><component :is="icon" /></span>

    <span class="oa-shortcut__text">
      <span class="oa-shortcut__row">
        <span class="oa-shortcut__name">{{ name }}</span>
        <span v-if="soon" class="oa-shortcut__soon">待开放</span>
      </span>
      <span class="oa-shortcut__meta">{{ meta }}</span>
    </span>

    <!-- count 为 0 时 a-badge 自身就不渲染角标，这里再显式判断一次，避免语义含糊 -->
    <a-badge v-if="badgeCount > 0" class="oa-shortcut__badge" :count="badgeCount" />
  </div>
</template>

<style scoped>
/* 只做布局排布；颜色 / 字号 / 圆角一律取 src/theme 的 CSS 变量 */
.oa-shortcut {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

/* 只有能跳转的入口显示手型，「待开放」保持普通光标，避免暗示可点 */
.oa-shortcut[role='link'] { cursor: pointer; }

.oa-shortcut__icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 44px;
  height: 44px;
  font-size: 18px;
  border-radius: var(--oa-radius-lg);
}

.oa-shortcut--brand .oa-shortcut__icon {
  color: var(--oa-primary);
  background: var(--oa-primary-soft);
}

/* 紫色档位没有对应语义色，用 oaToneSurface（设计稿里的柔和图标底色） */
.oa-shortcut--violet .oa-shortcut__icon {
  color: var(--oa-tone-purple-icon);
  background: var(--oa-tone-purple);
}

.oa-shortcut--success .oa-shortcut__icon {
  color: var(--oa-semantic-success);
  background: var(--oa-semantic-success-soft);
}

.oa-shortcut--warning .oa-shortcut__icon {
  color: var(--oa-semantic-warning);
  background: var(--oa-semantic-warning-soft);
}

.oa-shortcut__text {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.oa-shortcut__row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.oa-shortcut__name {
  overflow: hidden;
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/*
 * 「待开放」小标：浅底 + 细边框 + 灰字。
 * 刻意用弱化色而不是告警色 —— 它只是「入口还没接通」的说明，不是需要用户处理的异常，
 * 用 warning 色会和真正需要处理的待办抢注意力。
 */
.oa-shortcut__soon {
  flex: none;
  padding: 0 6px;
  font-size: var(--oa-font-micro);
  line-height: 17px;
  color: var(--oa-text-tertiary);
  background: var(--oa-bg-muted);
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius-xs);
}

/* 说明文字可能长于卡片宽度（「待我审批 · 我的申请 · 我已审批」），超出时省略而不是撑破卡片 */
.oa-shortcut__meta {
  overflow: hidden;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 角标贴卡片最右：flex 容器里用 auto 外边距，不依赖绝对定位 */
.oa-shortcut__badge { margin-left: auto; }
</style>
