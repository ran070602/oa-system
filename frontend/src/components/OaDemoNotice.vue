<script setup lang="ts">
/**
 * 演示数据提示条。
 *
 * 产品要求（任务书第四节第 6/7 条）：暂时没有后端接口的区域必须**明确标注**为演示数据，
 * 不得把演示数据冒充真实业务数据。所有展示假数据的页面都必须在显著位置挂这条提示。
 */
withDefaults(
  defineProps<{
    /** 提示文案；默认覆盖「本页存在演示数据」的通用说法 */
    text?: string
  }>(),
  { text: '本页包含演示数据，对应的后端接口尚未提供，不代表真实业务数据。' },
)
</script>

<template>
  <a-alert class="oa-demo-notice" type="warning" show-icon :message="text" />
</template>

<style scoped>
.oa-demo-notice {
  font-size: 13px;
  border-radius: var(--oa-radius);
}
</style>
