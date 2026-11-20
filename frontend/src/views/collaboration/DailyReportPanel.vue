<script setup lang="ts">
/**
 * 工作日报右栏：草稿就地编辑 / 已提交只读。
 *
 * 契约要点（`docs/api/work-collaboration-v1.md`）：
 * - 保存与提交都要带最新 `revision`，版本过期返回 409 —— 这里如实提示并让父组件重新拉取，
 *   不自动覆盖别人的修改；
 * - 提交要求「今日完成」非空，提交后只读；
 * - 三个内容字段各最多 4000 字符。
 */
import { computed, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { submitDailyReport, updateDailyReport } from '../../api/collaboration'
import { ApiError } from '../../api/http'
import { dailyReportStatusOf } from '../../theme'
import type { DailyReport } from '../../types/collaboration'
import { REPORT_FIELD_MAX, formatDateTimeText } from '../../utils/collaboration'

const props = defineProps<{
  report: DailyReport | null
  /** 只有「我的日报」里的草稿可编辑；下属日报与已提交日报一律只读 */
  editable: boolean
}>()

const emit = defineEmits<{
  updated: [report: DailyReport]
  /** 版本过期：父组件需要重新拉列表 */
  stale: []
}>()

const [messageApi, contextHolder] = message.useMessage()

const completed = ref('')
const nextPlan = ref('')
const blockers = ref('')
const saving = ref(false)
const submitting = ref(false)

const status = computed(() => dailyReportStatusOf(props.report?.submittedAt ?? null))
const canSubmit = computed(() => completed.value.trim().length > 0)

/** 切换日报时把表单同步成该条的当前内容 */
watch(
  () => props.report?.id,
  () => {
    completed.value = props.report?.completed ?? ''
    nextPlan.value = props.report?.nextPlan ?? ''
    blockers.value = props.report?.blockers ?? ''
  },
  { immediate: true },
)

function errorText(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback
}

async function save() {
  const report = props.report
  if (!report || saving.value) return
  saving.value = true
  try {
    const updated = await updateDailyReport(report.id, {
      revision: report.revision,
      // 省略即清空：这里显式传字符串，空串与不填等价
      completed: completed.value,
      nextPlan: nextPlan.value,
      blockers: blockers.value,
    })
    emit('updated', updated)
    messageApi.success('草稿已保存')
  } catch (error) {
    messageApi.error(errorText(error, '保存失败，请稍后重试'))
    if (error instanceof ApiError && error.status === 409) emit('stale')
  } finally {
    saving.value = false
  }
}

async function submit() {
  const report = props.report
  if (!report || submitting.value) return
  submitting.value = true
  try {
    const updated = await submitDailyReport(report.id, report.revision)
    emit('updated', updated)
    messageApi.success('日报已提交')
  } catch (error) {
    messageApi.error(errorText(error, '提交失败，请稍后重试'))
    if (error instanceof ApiError && error.status === 409) emit('stale')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <contextHolder />
  <section class="oa-report">
    <a-empty v-if="!report" class="oa-report__empty" description="选择左侧的一篇日报查看详情" />

    <template v-else>
      <header class="oa-report__head">
        <h2 class="oa-report__date">{{ report.reportDate }}</h2>
        <a-tag :color="status.color">{{ status.label }}</a-tag>
        <span v-if="report.submittedAt" class="oa-report__meta">提交于 {{ formatDateTimeText(report.submittedAt) }}</span>
        <span v-if="!editable" class="oa-report__meta">{{ report.authorName }}</span>
      </header>

      <div class="oa-report__body">
        <div class="oa-report__field">
          <label class="oa-report__label">今日完成<span v-if="editable" class="oa-report__required">*</span></label>
          <a-textarea
            v-model:value="completed"
            :rows="5"
            :maxlength="REPORT_FIELD_MAX"
            show-count
            :disabled="!editable"
            placeholder="写今天完成的事"
          />
        </div>

        <div class="oa-report__field">
          <label class="oa-report__label">明日计划</label>
          <a-textarea
            v-model:value="nextPlan"
            :rows="4"
            :maxlength="REPORT_FIELD_MAX"
            show-count
            :disabled="!editable"
            placeholder="写明天打算做什么"
          />
        </div>

        <div class="oa-report__field">
          <label class="oa-report__label">阻塞与风险</label>
          <a-textarea
            v-model:value="blockers"
            :rows="3"
            :maxlength="REPORT_FIELD_MAX"
            show-count
            :disabled="!editable"
            placeholder="可选"
          />
        </div>
      </div>

      <footer v-if="editable" class="oa-report__foot">
        <a-button :loading="saving" :disabled="submitting" @click="save">保存草稿</a-button>
        <a-popconfirm
          title="提交后本日报不可再修改，确认提交？"
          ok-text="提交"
          cancel-text="取消"
          :disabled="!canSubmit || saving"
          @confirm="submit"
        >
          <a-button type="primary" :loading="submitting" :disabled="!canSubmit || saving">提交日报</a-button>
        </a-popconfirm>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.oa-report {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-report__empty {
  flex: 1;
  padding: var(--oa-space-xl);
}

.oa-report__head {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  flex: none;
  padding: var(--oa-space) var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-report__date {
  margin: 0;
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-report__meta {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-report__meta:first-of-type {
  margin-left: auto;
}

.oa-report__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--oa-space-lg);
}

.oa-report__field + .oa-report__field {
  margin-top: var(--oa-space);
}

.oa-report__label {
  display: block;
  margin-bottom: var(--oa-space-xs);
  font-size: var(--oa-font-caption);
  color: var(--oa-text-secondary);
}

.oa-report__required {
  margin-left: 2px;
  color: var(--oa-semantic-error);
}

.oa-report__foot {
  display: flex;
  justify-content: flex-end;
  gap: var(--oa-space-sm);
  flex: none;
  padding: var(--oa-space-sm) var(--oa-space-lg);
  border-top: 1px solid var(--oa-border-light);
}
</style>