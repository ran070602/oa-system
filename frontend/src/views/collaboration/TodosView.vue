<script setup lang="ts">
/**
 * 我的待办（`/collab/todos`）。
 *
 * 契约：`docs/api/work-collaboration-v1.md`「我的待办与日程」。
 *
 * 三条业务约束直接决定了这个页面的形态：
 * 1. **只读聚合**：待办不提供办理入口，处理操作仍走各来源的原接口，所以行内只有「去处理」；
 * 2. **列表标识是 `source + taskId`**：审批条目的 `id` 是业务申请 ID、`taskId` 是 Flowable 任务 ID，
 *    不能把两者混用；
 * 3. 审批范围需要 `leave.decide` 权限，**没有权限时后端返回空集合**（不是报错），
 *    因此审批页签的空态要说明这一点，而不是显示「暂无数据」让人以为系统坏了。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import type { TableColumnsType, TablePaginationConfig } from 'ant-design-vue'
import { useRouter } from 'vue-router'
import { getMyTodos } from '../../api/personal-work'
import { ApiError } from '../../api/http'
import { oaPaginationDefaults, oaTableDefaults, todoSourceOf, todoStatusOf } from '../../theme'
import type { TodoItem, TodoScope } from '../../types/personal-work'
import { todoKey, todoTarget, todoTitle } from '../../utils/collaboration'

const router = useRouter()
const [messageApi, contextHolder] = message.useMessage()

const scope = ref<TodoScope>('ALL')
const todos = ref<TodoItem[]>([])
const loading = ref(false)
const loadError = ref('')

const pagination = reactive<TablePaginationConfig>({
  ...oaPaginationDefaults,
  current: 1,
  total: 0,
  showTotal: (total: number) => `共 ${total} 条`,
})

const columns: TableColumnsType = [
  { title: '来源', dataIndex: 'source', key: 'source', width: 110 },
  { title: '标题', dataIndex: 'title', key: 'title', ellipsis: true },
  { title: '申请人', dataIndex: 'applicantName', key: 'applicantName', width: 130 },
  { title: '到期日', dataIndex: 'dueDate', key: 'dueDate', width: 120 },
  { title: '状态', dataIndex: 'status', key: 'status', width: 110 },
  { title: '操作', key: 'action', width: 90 },
]

const isEmpty = computed(() => !loading.value && !loadError.value && todos.value.length === 0)

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const result = await getMyTodos({
      scope: scope.value,
      page: pagination.current ?? 1,
      size: pagination.pageSize ?? oaPaginationDefaults.defaultPageSize,
    })
    todos.value = result.records
    pagination.total = result.total
  } catch (error) {
    todos.value = []
    pagination.total = 0
    loadError.value = error instanceof ApiError ? error.message : '待办加载失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

function onTabChange(key: unknown) {
  if (typeof key !== 'string') return
  scope.value = key as TodoScope
  pagination.current = 1
  void load()
}

function onTableChange(page: TablePaginationConfig) {
  pagination.current = page.current ?? 1
  pagination.pageSize = page.pageSize ?? oaPaginationDefaults.defaultPageSize
  void load()
}

/** 「去处理」：按来源跳到对应业务页面并带上任务预选参数 */
function handleTodo(item: TodoItem) {
  const target = todoTarget(item)
  if (!target) {
    messageApi.warning('暂不支持该来源的处理入口')
    return
  }
  void router.push(target)
}

onMounted(load)
</script>

<template>
  <contextHolder />
  <section class="oa-todos">
    <div class="oa-todos__panel">
      <a-tabs :active-key="scope" class="oa-todos__tabs" @change="onTabChange">
        <a-tab-pane key="ALL" tab="全部" />
        <a-tab-pane key="WORK" tab="协作任务" />
        <a-tab-pane key="APPROVAL" tab="审批" />
      </a-tabs>

      <a-result
        v-if="loadError"
        status="error"
        title="待办加载失败"
        :sub-title="`${loadError}。请检查网络后重试。`"
      >
        <template #extra>
          <a-button type="primary" @click="load">重试</a-button>
        </template>
      </a-result>

      <div v-else class="oa-todos__body">
        <a-table
          v-bind="oaTableDefaults"
          :columns="columns"
          :data-source="todos"
          :loading="loading"
          :pagination="pagination"
          :row-key="todoKey"
          @change="onTableChange"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'source'">
              <a-tag :color="todoSourceOf(record.source).color">{{ todoSourceOf(record.source).label }}</a-tag>
            </template>

            <template v-else-if="column.key === 'title'">
              <span class="oa-todos__title">{{ todoTitle(record) }}</span>
            </template>

            <template v-else-if="column.key === 'applicantName'">
              {{ record.applicantName ?? '—' }}
            </template>

            <template v-else-if="column.key === 'dueDate'">
              {{ record.dueDate ?? '—' }}
            </template>

            <template v-else-if="column.key === 'status'">
              <a-tag :color="todoStatusOf(record.source, record.status).color">
                {{ todoStatusOf(record.source, record.status).label }}
              </a-tag>
            </template>

            <template v-else-if="column.key === 'action'">
              <a-button v-if="todoTarget(record)" type="link" size="small" @click="handleTodo(record)">
                去处理
              </a-button>
              <span v-else class="oa-todos__muted">—</span>
            </template>
          </template>

          <template #emptyText>
            <a-empty :description="isEmpty && scope === 'APPROVAL' ? '当前没有审批待办（审批权限不足时这里也为空）' : '暂无待办'" />
          </template>
        </a-table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.oa-todos {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.oa-todos__panel {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  padding: 0 var(--oa-space-lg);
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-todos__tabs {
  flex: none;
}

.oa-todos__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
  padding-bottom: var(--oa-space);
}

.oa-todos__title {
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-todos__muted {
  color: var(--oa-text-quaternary);
}
</style>
