<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import OaPageHero from '../../components/OaPageHero.vue'
import { oaSpacing } from '../../theme'
import { APPLY_UNKNOWN_NAME, findApplyType } from './apply-catalog'

const route = useRoute()
const router = useRouter()

/**
 * `/apply/:type` 的业务入口白名单查表。
 * 不在白名单里（手改 URL / 旧链接）时回退到「未知申请类型」，而不是猜一个业务名。
 */
const entry = computed(() => findApplyType(route.params.type))

const pageTitle = computed(() => entry.value?.name ?? APPLY_UNKNOWN_NAME)

const pageSubtitle = computed(() =>
  entry.value
    ? `${entry.value.description}；该业务尚未开发，当前仅提供入口占位`
    : '未在申请类型白名单中找到该类型，请从「发起申请」重新选择',
)

function backToApply() {
  void router.push('/apply')
}

function backToDashboard() {
  void router.push('/dashboard')
}
</script>

<template>
  <section class="apply-stub">
    <OaPageHero :title="pageTitle" :subtitle="pageSubtitle" />

    <a-card class="apply-stub__result">
      <!--
        这里只有「功能开发中」的说明与返回入口，**没有**任何表单、提交按钮或成功提示：
        该业务的后端接口尚未提供，伪造一个可提交的表单会误导使用者。
      -->
      <a-result
        status="info"
        title="该申请功能开发中"
        sub-title="后端接口尚未提供，当前仅提供入口占位；本页不会提交或保存任何数据。"
      >
        <template #extra>
          <a-space :size="oaSpacing.sm">
            <a-button type="primary" @click="backToApply">返回发起申请</a-button>
            <a-button @click="backToDashboard">返回工作台</a-button>
          </a-space>
        </template>
      </a-result>
    </a-card>
  </section>
</template>

<style scoped>
.apply-stub {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
</style>
