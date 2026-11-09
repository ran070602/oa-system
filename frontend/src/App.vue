<script setup lang="ts">
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import OaThemeProvider from './theme/OaThemeProvider.vue'
</script>

<template>
  <!-- OaThemeProvider：Ant Design Vue 全局主题（品牌色 / 中文语言包），仅此一处 -->
  <OaThemeProvider>
    <!-- Element Plus 为存量页面保留，待页面迁移完成后可移除 -->
    <el-config-provider :locale="zhCn"><RouterView /></el-config-provider>
  </OaThemeProvider>
</template>
