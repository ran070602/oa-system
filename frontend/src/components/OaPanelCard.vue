<script setup lang="ts">
/**
 * 信息面板卡片：标题栏（可带图标 / 右侧操作）+ 内容区。
 *
 * 使用场景：工作台的「我的日程 / 个人待办 / 考勤信息 / 我的消息」这类
 * 需要「标题 + 查看全部」结构的区块。比直接写 `<a-card>` 更容易保持五个页面一致。
 */
defineProps<{ title: string }>()
</script>

<template>
  <section class="oa-panel">
    <header class="oa-panel__head">
      <h2 class="oa-panel__title">
        <span v-if="$slots.icon" class="oa-panel__icon"><slot name="icon" /></span>
        {{ title }}
      </h2>
      <div v-if="$slots.extra" class="oa-panel__extra"><slot name="extra" /></div>
    </header>
    <div class="oa-panel__body"><slot /></div>
  </section>
</template>

<style scoped>
.oa-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
  box-shadow: var(--oa-card-shadow);
}

.oa-panel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--oa-space);
  padding: 14px 20px 0;
}

.oa-panel__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-panel__icon { display: inline-flex; color: var(--oa-primary); }

.oa-panel__extra { font-size: var(--oa-font-caption); }

/* `min-height: 0` 是必须的：面板卡片要能铺满父容器、把溢出交给内容区自己滚，
   否则 flex 子项默认的 min-height:auto 会让卡片被内容顶高、滚动条跑到整页上。 */
.oa-panel__body { flex: 1; min-height: 0; padding: 12px 20px 18px; }
</style>
