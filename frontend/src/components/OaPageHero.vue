<script setup lang="ts">
/**
 * 一级页面统一的头部横幅：标题 + 一行说明 + 右侧装饰。
 *
 * 使用场景：工作台 / 审批中心 / 发起申请 / 组织通讯录 / 个人中心 五个一级页面。
 * 五个页面都用它，保证标题字号、间距、卡片圆角完全一致。
 *
 * 说明：设计稿右侧是建筑实景照片，仓库内没有该素材，
 * 这里用品牌色渐变 + 半透明几何形做占位（见报告中的视觉差异清单）。
 */
defineProps<{
  /** 页面主标题 */
  title: string
  /** 副标题 / 一句话说明 */
  subtitle?: string
}>()
</script>

<template>
  <header class="oa-hero">
    <div class="oa-hero__text">
      <h1 class="oa-hero__title">{{ title }}</h1>
      <p v-if="subtitle" class="oa-hero__subtitle">{{ subtitle }}</p>
      <div v-if="$slots.actions" class="oa-hero__actions"><slot name="actions" /></div>
    </div>
    <div class="oa-hero__art" aria-hidden="true">
      <span class="oa-hero__shape oa-hero__shape--a" />
      <span class="oa-hero__shape oa-hero__shape--b" />
      <span class="oa-hero__shape oa-hero__shape--c" />
    </div>
  </header>
</template>

<style scoped>
.oa-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space-lg);
  padding: 20px 24px;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
  box-shadow: var(--oa-card-shadow);
}

.oa-hero__title {
  margin: 0;
  font-size: var(--oa-font-display);
  font-weight: 700;
  line-height: 1.35;
  color: var(--oa-text-strong);
}

.oa-hero__subtitle {
  margin: 8px 0 0;
  font-size: var(--oa-font-small);
  line-height: 1.6;
  color: var(--oa-text-secondary);
}

.oa-hero__actions { margin-top: 14px; }

/* 右侧装饰：品牌色渐变 + 半透明几何形，代替设计稿里的建筑照片 */
.oa-hero__art {
  position: relative;
  flex: none;
  width: 240px;
  height: 76px;
  overflow: hidden;
  border-radius: var(--oa-radius);
  background: linear-gradient(135deg, var(--oa-primary-hover) 0%, var(--oa-primary) 46%, var(--oa-primary-active) 100%);
}

.oa-hero__shape {
  position: absolute;
  bottom: 0;
  background: var(--oa-text-on-primary);
  opacity: 0.16;
  border-radius: 3px 3px 0 0;
}

.oa-hero__shape--a { left: 28px; width: 26px; height: 46px; }
.oa-hero__shape--b { left: 64px; width: 34px; height: 62px; opacity: 0.24; }
.oa-hero__shape--c { left: 108px; width: 22px; height: 38px; }

@media (max-width: 1180px) {
  .oa-hero__art { display: none; }
}
</style>
