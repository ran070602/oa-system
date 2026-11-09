<script setup lang="ts">
import { useRouter } from 'vue-router'
import OaPageHero from '../../components/OaPageHero.vue'
import { applyGroups } from './apply-catalog'
import type { ApplyType } from './apply-catalog'

const router = useRouter()

/**
 * 进入对应业务的页面。
 *
 * 注意：这 7 项业务**全部尚未开发**，跳转到的是 `ApplyStubView.vue` 空壳页，
 * 该页只有说明与返回按钮，不提供任何表单与提交能力（任务书要求：不得伪造已完成的业务功能）。
 */
function openApply(type: ApplyType) {
  void router.push(`/apply/${type}`)
}
</script>

<template>
  <section class="apply-center">
    <OaPageHero title="发起申请" subtitle="选择申请类型，发起各类行政与业务流程" />

    <section v-for="group in applyGroups" :key="group.key" class="apply-group">
      <h2 class="apply-group__title">{{ group.title }}</h2>

      <div class="apply-group__grid">
        <!--
          可点击卡片：图标 + 名称 + 一行说明；尚未接入真实接口的类型在右上角显示「开发中」标记。
          卡片根节点是 a-card，额外挂 role/tabindex 以获得键盘可达性（Enter / Space 与点击同效）。
        -->
        <a-card
          v-for="entry in group.entries"
          :key="entry.type"
          class="apply-card"
          hoverable
          role="button"
          tabindex="0"
          :aria-label="entry.available ? entry.name : `${entry.name}（开发中）`"
          @click="openApply(entry.type)"
          @keydown.enter="openApply(entry.type)"
          @keydown.space.prevent="openApply(entry.type)"
        >
          <div class="apply-card__head">
            <span class="apply-card__icon" aria-hidden="true">
              <component :is="entry.icon" />
            </span>
            <!-- 颜色取语义预设名 warning（由 oaTheme 的 colorWarning 派生），不硬编码色值；
                 这里是「功能尚未可用」的开发状态标记，不是审批状态，故不走 approvalStatusOf。 -->
            <a-tag v-if="!entry.available" color="warning" class="apply-card__tag">开发中</a-tag>
          </div>

          <h3 class="apply-card__name">{{ entry.name }}</h3>
          <p class="apply-card__desc">{{ entry.description }}</p>
        </a-card>
      </div>
    </section>

    <p class="apply-center__footnote">
      所有申请业务均未接入后端，点击进入的是空壳页：当前不提供表单填写、提交与审批流转。
    </p>
  </section>
</template>

<style scoped>
.apply-center {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}

.apply-group {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-sm);
}

.apply-group__title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--oa-text-strong);
}

/* 卡片网格：gap 16px（frontend/src/theme 的 oaSpacing.base） */
.apply-group__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: var(--oa-space);
}

.apply-card {
  cursor: pointer;
}

/* 键盘 Tab 到卡片时必须看得见焦点：不能因为 hoverable 的阴影替代焦点提示 */
.apply-card:focus-visible {
  outline: 2px solid var(--oa-primary);
  outline-offset: 2px;
}

.apply-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--oa-space-sm);
}

.apply-card__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  font-size: 18px;
  color: var(--oa-primary);
  background: var(--oa-primary-soft);
  border-radius: var(--oa-radius);
}

.apply-card__tag {
  flex: none;
  margin: 0;
}

.apply-card__name {
  margin: var(--oa-space) 0 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.4;
  color: var(--oa-text-strong);
}

.apply-card__desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--oa-text-secondary);
}

.apply-center__footnote {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--oa-text-tertiary);
}
</style>
