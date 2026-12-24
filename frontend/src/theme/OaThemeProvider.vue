<script setup lang="ts">
/**
 * OA 全局主题提供者。
 *
 * 职责：
 * 1. 注入 Ant Design Vue 主题令牌（品牌色、字号、圆角、组件密度）；
 * 2. 注入中文语言包（分页、日期、空状态等内置文案）；
 * 3. 作为未来切换暗色 / 紧凑主题的唯一入口。
 *
 * 使用方式：只在 App.vue 挂载一次。业务页面不要重复包裹 ConfigProvider，
 * 也不要单独覆盖主题令牌（需要新增令牌请改 src/theme/tokens.ts）。
 */
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { oaTheme } from './tokens'

defineOptions({ name: 'OaThemeProvider' })
</script>

<template>
  <a-config-provider :theme="oaTheme" :locale="zhCN">
    <slot />
  </a-config-provider>
</template>
