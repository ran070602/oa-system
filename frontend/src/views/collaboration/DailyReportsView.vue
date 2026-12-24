<script setup lang="ts">
/**
 * 工作日报（`/collab/reports`）：左列表 + 右就地编辑。
 *
 * 契约：`docs/api/work-collaboration-v1.md`。
 * - `scope=MINE` 含本人草稿；`scope=TEAM` 只返回当前直属下属**已提交**的日报；
 * - 每人每天一份，重复创建返回 409 —— 这里把 409 当作「今天的日报已存在」，
 *   直接打开那一条，而不是甩一个错误给用户；
 * - 允许补写历史日期，不接受未来日期（本地先拦一次，服务端仍会再校验）。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { createDailyReport, getDailyReports } from '../../api/collaboration'
import { ApiError } from '../../api/http'
import { dailyReportStatusOf, oaPaginationDefaults } from '../../theme'
import type { DailyReport, DailyReportScope } from '../../types/collaboration'
import { formatDateTimeText, isReportDateAllowed, reportSummary, todayDate } from '../../utils/collaboration'
import DailyReportPanel from './DailyReportPanel.vue'

const [messageApi, contextHolder] = message.useMessage()

const scope = ref<DailyReportScope>('MINE')
const reports = ref<DailyReport[]>([])
const loading = ref(false)
const loadError = ref('')
const selectedId = ref<string | null>(null)
const creating = ref(false)
const createOpen = ref(false)
const createDate = ref<string>(todayDate())

const pagination = reactive<TablePaginationConfig>({
  ...oaPaginationDefaults,
  current: 1,
  total: 0,
  showTotal: (total: number) => `共 ${total} 篇`,
})

const selected = computed(() => reports.value.find((item) => item.id === selectedId.value) ?? null)
/** 只有本人的草稿可编辑 */
const editable = computed(() => scope.value === 'MINE' && selected.value?.submittedAt === null)
const isEmpty = computed(() => !loading.value && !loadError.value && reports.value.length === 0)

async function load(keepSelection = true) {
  loading.value = true
  loadError.value = ''
  try {
    const result = await getDailyReports({
      scope: scope.value,
      page: pagination.current ?? 1,
      size: pagination.pageSize ?? oaPaginationDefaults.defaultPageSize,
    })
    reports.value = result.records
    pagination.total = result.total
    const stillThere = keepSelection && result.records.some((item) => item.id === selectedId.value)
    if (!stillThere) selectedId.value = result.records[0]?.id ?? null
  } catch (error) {
    reports.value = []
    pagination.total = 0
    selectedId.value = null
    loadError.value = error instanceof ApiError ? error.message : '日报加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function onTabChange(key: unknown) {
  if (typeof key !== 'string') return
  scope.value = key as DailyReportScope
  selectedId.value = null
  pagination.current = 1
  void load(false)
}

function onPageChange(page: number) {
  pagination.current = page
  void load(false)
}

function openCreate() {
  createDate.value = todayDate()
  createOpen.value = true
}

/** 创建草稿：当天已有日报时后端返回 409，这里改为直接打开已存在的那一篇 */
async function confirmCreate() {
  if (creating.value) return
  if (!isReportDateAllowed(createDate.value)) {
    messageApi.error('不能写未来日期的日报')
    return
  }
  creating.value = true
  try {
    const created = await createDailyReport({ reportDate: createDate.value })
    createOpen.value = false
    scope.value = 'MINE'
    pagination.current = 1
    await load(false)
    selectedId.value = created.id
    messageApi.success('已创建草稿')
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      createOpen.value = false
      messageApi.info('该日期已有日报，已为你打开')
      await load(false)
      const existing = reports.value.find((item) => item.reportDate === createDate.value)
      if (existing) {
        selectedId.value = existing.id
      } else {
        // 不在当前页时给出明确指引，而不是静默失败
        messageApi.warning('该日期的日报不在当前页，请翻页查找')
      }
    } else {
      messageApi.error(error instanceof ApiError ? error.message : '创建失败，请稍后重试')
    }
  } finally {
    creating.value = false
  }
}

/** 子组件保存 / 提交成功后就地更新列表行，避免整页刷新导致编辑态丢失 */
function onUpdated(updated: DailyReport) {
  const index = reports.value.findIndex((item) => item.id === updated.id)
  if (index >= 0) reports.value.splice(index, 1, updated)
}

onMounted(() => void load(false))
</script>

<template>
  <contextHolder />
  <section class="oa-reports">
    <div class="oa-reports__list">
      <header class="oa-reports__head">
        <a-tabs :active-key="scope" class="oa-reports__tabs" @change="onTabChange">
          <a-tab-pane key="MINE" tab="我的日报" />
          <a-tab-pane key="TEAM" tab="下属日报" />
        </a-tabs>
        <a-button type="primary" :disabled="scope === 'TEAM'" @click="openCreate">写日报</a-button>
      </header>

      <div class="oa-reports__body">
        <a-spin v-if="loading && reports.length === 0" class="oa-reports__state" />

        <a-result
          v-else-if="loadError"
          class="oa-reports__state"
          status="error"
          title="日报加载失败"
          :sub-title="`${loadError}。请检查网络后重试。`"
        >
          <template #extra><a-button type="primary" @click="load(false)">重试</a-button></template>
        </a-result>

        <a-empty
          v-else-if="isEmpty"
          class="oa-reports__state"
          :description="scope === 'TEAM' ? '下属还没有提交日报' : '还没有写过日报'"
        />

        <template v-else>
          <button
            v-for="item in reports"
            :key="item.id"
            type="button"
            class="oa-report-row"
            :class="{ 'oa-report-row--on': item.id === selectedId }"
            @click="selectedId = item.id"
          >
            <span class="oa-report-row__main">
              <span class="oa-report-row__date">
                {{ item.reportDate }}
                <template v-if="scope === 'TEAM'"> · {{ item.authorName }}</template>
              </span>
              <span class="oa-report-row__summary">{{ reportSummary(item) }}</span>
            </span>
            <span class="oa-report-row__side">
              <a-tag :color="dailyReportStatusOf(item.submittedAt).color">
                {{ dailyReportStatusOf(item.submittedAt).label }}
              </a-tag>
              <span class="oa-report-row__time">
                {{ item.submittedAt ? formatDateTimeText(item.submittedAt) : '' }}
              </span>
            </span>
          </button>
        </template>
      </div>

      <footer v-if="pagination.total && pagination.total > (pagination.pageSize ?? 10)" class="oa-reports__foot">
        <a-pagination
          v-bind="oaPaginationDefaults"
          size="small"
          :current="pagination.current"
          :total="pagination.total"
          :show-size-changer="false"
          @change="onPageChange"
        />
      </footer>
    </div>

    <DailyReportPanel :report="selected" :editable="editable" @updated="onUpdated" @stale="load(true)" />

    <a-modal
      v-model:open="createOpen"
      title="写日报"
      :width="420"
      centered
      :mask-closable="!creating"
      :confirm-loading="creating"
      ok-text="创建草稿"
      cancel-text="取消"
      @ok="confirmCreate"
    >
      <a-form layout="vertical">
        <a-form-item label="日报日期">
          <a-date-picker
            v-model:value="createDate"
            value-format="YYYY-MM-DD"
            :allow-clear="false"
            style="width: 100%"
          />
        </a-form-item>
      </a-form>
    </a-modal>
  </section>
</template>

<style scoped>
.oa-reports {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: var(--oa-content-gap);
  flex: 1;
  min-height: 0;
}

.oa-reports__list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-reports__head {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  flex: none;
  padding: 0 var(--oa-space) 0 var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-reports__tabs {
  flex: 1;
  min-width: 0;
}

.oa-reports__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--oa-space-sm);
}

.oa-reports__state {
  padding: var(--oa-space-lg);
}

.oa-reports__foot {
  flex: none;
  display: flex;
  justify-content: center;
  padding: var(--oa-space-sm);
  border-top: 1px solid var(--oa-border-light);
}

.oa-report-row {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  width: 100%;
  padding: 10px 12px;
  text-align: left;
  background: none;
  border: none;
  border-radius: var(--oa-radius);
  cursor: pointer;
}

.oa-report-row:hover {
  background: var(--oa-bg-muted);
}

.oa-report-row--on,
.oa-report-row--on:hover {
  background: var(--oa-primary-soft);
  box-shadow: inset 0 0 0 1px var(--oa-primary-border);
}

.oa-report-row__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.oa-report-row__date {
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-report-row__summary {
  overflow: hidden;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-report-row__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex: none;
}

.oa-report-row__time {
  font-size: var(--oa-font-micro);
  color: var(--oa-text-quaternary);
}

@media (max-width: 1024px) {
  .oa-reports {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
