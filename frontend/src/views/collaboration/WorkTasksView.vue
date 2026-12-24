<script setup lang="ts">
/**
 * 协作任务（`/collab/tasks`）：左列表（分配给我 / 我发起的）+ 右详情。
 *
 * 契约：`docs/api/work-collaboration-v1.md`。
 * - `scope=ASSIGNED` 查分配给我，`CREATED` 查我发起的，两者都按 ID 倒序；
 * - 任务详情对**发起人和负责人**都可读，所以从「我的待办」深链过来的任务
 *   （`?task=<id>`）即使不在当前页签的列表里也能打开；
 * - 状态流转的权限判定在 `WorkTaskPanel` 里，用的是后端同一套规则
 *   （负责人推进、发起人取消、终态不可再改）。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import { useRoute, useRouter } from 'vue-router'
import { getWorkTask, getWorkTasks } from '../../api/collaboration'
import { ApiError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import { oaPaginationDefaults, workTaskStatusOf } from '../../theme'
import type { WorkTask, WorkTaskScope } from '../../types/collaboration'
import { formatDateText, isTaskOverdue } from '../../utils/collaboration'
import WorkTaskCreateModal from './WorkTaskCreateModal.vue'
import WorkTaskPanel from './WorkTaskPanel.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const [messageApi, contextHolder] = message.useMessage()

const scope = ref<WorkTaskScope>('ASSIGNED')
const tasks = ref<WorkTask[]>([])
const loading = ref(false)
const loadError = ref('')
const selected = ref<WorkTask | null>(null)
const detailLoading = ref(false)
const detailError = ref('')
const createOpen = ref(false)

const pagination = reactive<TablePaginationConfig>({
  ...oaPaginationDefaults,
  current: 1,
  total: 0,
  showTotal: (total: number) => `共 ${total} 条`,
})

const myEmployeeId = computed(() => String(auth.currentUser?.employeeId ?? ''))
const isEmpty = computed(() => !loading.value && !loadError.value && tasks.value.length === 0)
/** 深链里的任务 ID（来自「我的待办」的「去处理」） */
const deepLinkId = computed(() => (typeof route.query.task === 'string' && route.query.task ? route.query.task : null))

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const result = await getWorkTasks({
      scope: scope.value,
      page: pagination.current ?? 1,
      size: pagination.pageSize ?? oaPaginationDefaults.defaultPageSize,
    })
    tasks.value = result.records
    pagination.total = result.total
    if (selected.value) {
      const fresh = result.records.find((item) => item.id === selected.value?.id)
      if (fresh) selected.value = fresh
    } else if (!deepLinkId.value && result.records[0]) {
      // 没有深链、也还没选中任何一条时，默认打开第一条，避免右栏空着
      // （这里直接赋值而不写地址栏：自动选中不该产生 ?task= 历史记录）
      selected.value = result.records[0]
    }
  } catch (error) {
    tasks.value = []
    pagination.total = 0
    loadError.value = error instanceof ApiError ? error.message : '任务加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function onTabChange(key: unknown) {
  if (typeof key !== 'string') return
  scope.value = key as WorkTaskScope
  pagination.current = 1
  void load()
}

function onPageChange(page: number) {
  pagination.current = page
  void load()
}

/** 选中任务：同时把任务 ID 写进地址栏，刷新与分享后仍能落到同一条 */
function selectTask(task: WorkTask) {
  selected.value = task
  detailError.value = ''
  if (deepLinkId.value !== task.id) void router.replace({ query: { ...route.query, task: task.id } })
}

/** 打开指定 ID 的任务；不在当前列表时单独查详情（发起人与负责人都可读） */
async function openById(id: string) {
  const inList = tasks.value.find((item) => item.id === id)
  if (inList) {
    selected.value = inList
    detailError.value = ''
    return
  }
  detailLoading.value = true
  detailError.value = ''
  try {
    selected.value = await getWorkTask(id)
  } catch (error) {
    selected.value = null
    detailError.value = error instanceof ApiError ? error.message : '任务详情加载失败'
  } finally {
    detailLoading.value = false
  }
}

function onChanged(updated: WorkTask) {
  selected.value = updated
  const index = tasks.value.findIndex((item) => item.id === updated.id)
  if (index >= 0) tasks.value.splice(index, 1, updated)
}

function onCreate(created: WorkTask) {
  scope.value = 'ASSIGNED'
  pagination.current = 1
  void load().then(() => selectTask(created))
}

/** 409 或详情加载失败时的兜底：重新拉列表与详情 */
function reloadAll() {
  void load()
  const id = selected.value?.id ?? deepLinkId.value
  if (id) void openById(id)
}

watch(
  deepLinkId,
  (id) => {
    if (id) void openById(id)
    else selected.value = null
  },
  { immediate: true },
)

onMounted(() => void load())
</script>

<template>
  <contextHolder />
  <section class="oa-tasks">
    <div class="oa-tasks__list">
      <header class="oa-tasks__head">
        <a-tabs :active-key="scope" class="oa-tasks__tabs" @change="onTabChange">
          <a-tab-pane key="ASSIGNED" tab="分配给我" />
          <a-tab-pane key="CREATED" tab="我发起的" />
        </a-tabs>
        <a-button type="primary" @click="createOpen = true">新建任务</a-button>
      </header>

      <div class="oa-tasks__body">
        <a-spin v-if="loading && tasks.length === 0" class="oa-tasks__state" />

        <a-result
          v-else-if="loadError"
          class="oa-tasks__state"
          status="error"
          title="任务加载失败"
          :sub-title="`${loadError}。请检查网络后重试。`"
        >
          <template #extra><a-button type="primary" @click="load">重试</a-button></template>
        </a-result>

        <a-empty
          v-else-if="isEmpty"
          class="oa-tasks__state"
          :description="scope === 'ASSIGNED' ? '暂时没有分配给我的任务' : '我还没有发起过任务'"
        />

        <template v-else>
          <button
            v-for="item in tasks"
            :key="item.id"
            type="button"
            class="oa-task-row"
            :class="{ 'oa-task-row--on': item.id === selected?.id }"
            @click="selectTask(item)"
          >
            <span class="oa-task-row__main">
              <span class="oa-task-row__title">{{ item.title }}</span>
              <span class="oa-task-row__meta">
                {{ item.dueDate ? `截止 ${formatDateText(item.dueDate)}` : '无截止日期' }}
                · 负责人 {{ item.assigneeName }}
              </span>
            </span>
            <span class="oa-task-row__side">
              <a-tag :color="workTaskStatusOf(item.status).color">{{ workTaskStatusOf(item.status).label }}</a-tag>
              <span v-if="isTaskOverdue(item)" class="oa-task-row__overdue">已过期</span>
            </span>
          </button>
        </template>
      </div>

      <footer v-if="pagination.total && pagination.total > (pagination.pageSize ?? 10)" class="oa-tasks__foot">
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

    <WorkTaskPanel
      :task="selected"
      :my-employee-id="myEmployeeId"
      :loading="detailLoading"
      :error="detailError"
      @changed="onChanged"
      @stale="reloadAll"
    />

    <WorkTaskCreateModal v-model:open="createOpen" @created="onCreate" />
  </section>
</template>

<style scoped>
.oa-tasks {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: var(--oa-content-gap);
  flex: 1;
  min-height: 0;
}

.oa-tasks__list {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-tasks__head {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  flex: none;
  padding: 0 var(--oa-space) 0 var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-tasks__tabs {
  flex: 1;
  min-width: 0;
}

.oa-tasks__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--oa-space-sm);
}

.oa-tasks__state {
  padding: var(--oa-space-lg);
}

.oa-tasks__foot {
  flex: none;
  display: flex;
  justify-content: center;
  padding: var(--oa-space-sm);
  border-top: 1px solid var(--oa-border-light);
}

.oa-task-row {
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

.oa-task-row:hover {
  background: var(--oa-bg-muted);
}

.oa-task-row--on,
.oa-task-row--on:hover {
  background: var(--oa-primary-soft);
  box-shadow: inset 0 0 0 1px var(--oa-primary-border);
}

.oa-task-row__main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.oa-task-row__title {
  overflow: hidden;
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-strong);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-task-row__meta {
  overflow: hidden;
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.oa-task-row__side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 4px;
  flex: none;
}

.oa-task-row__overdue {
  font-size: var(--oa-font-micro);
  color: var(--oa-semantic-error);
}

@media (max-width: 1024px) {
  .oa-tasks {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
