<script setup lang="ts">
/**
 * 协作任务右栏：详情 + 状态操作。
 *
 * 契约（`docs/api/work-collaboration-v1.md` + `CollaborationService.changeTask`）：
 * - 非取消流转**只有负责人**能做：OPEN → IN_PROGRESS / COMPLETED，IN_PROGRESS → COMPLETED；
 * - **取消只有发起人**能做，且只能取消未完成的任务；
 * - 已完成 / 已取消是终态，任何人都不能再改，页面因此不渲染任何操作按钮；
 * - 越权返回 403、非法流转或并发冲突返回 409，两者都如实回显服务端原因。
 */
import { computed, ref } from 'vue'
import { message } from 'ant-design-vue'
import { changeWorkTaskStatus } from '../../api/collaboration'
import { ApiError } from '../../api/http'
import { workTaskStatusOf } from '../../theme'
import type { WorkTask, WorkTaskStatus } from '../../types/collaboration'
import { WORK_TASK_ACTION_LABELS, formatDateTimeText, isTaskOverdue, workTaskActions } from '../../utils/collaboration'

const props = withDefaults(
  defineProps<{
    task: WorkTask | null
    myEmployeeId: string
    loading?: boolean
    error?: string
  }>(),
  { loading: false, error: '' },
)

const emit = defineEmits<{
  changed: [task: WorkTask]
  /** 任务已被别人改过（409）：父组件需要重新拉列表 */
  stale: []
}>()

const [messageApi, contextHolder] = message.useMessage()
const acting = ref<WorkTaskStatus | null>(null)

const status = computed(() => workTaskStatusOf(props.task?.status ?? ''))
const availability = computed(() =>
  props.task ? workTaskActions(props.task, props.myEmployeeId) : { actions: [], primary: null },
)

function isDanger(action: string): boolean {
  return action === 'CANCEL'
}

/** 目标状态：取消 → CANCELLED，其余按动作名对应 */
function targetStatus(action: 'START' | 'COMPLETE' | 'CANCEL'): WorkTaskStatus {
  if (action === 'CANCEL') return 'CANCELLED'
  return action === 'COMPLETE' ? 'COMPLETED' : 'IN_PROGRESS'
}

function isActing(action: 'START' | 'COMPLETE' | 'CANCEL'): boolean {
  return acting.value === targetStatus(action)
}

async function act(next: WorkTaskStatus) {
  const task = props.task
  if (!task || acting.value) return
  acting.value = next
  try {
    const updated = await changeWorkTaskStatus(task.id, next)
    emit('changed', updated)
    messageApi.success('任务状态已更新')
  } catch (error) {
    messageApi.error(error instanceof ApiError ? error.message : '状态更新失败，请稍后重试')
    if (error instanceof ApiError && error.status === 409) emit('stale')
  } finally {
    acting.value = null
  }
}
</script>

<template>
  <contextHolder />
  <section class="oa-task">
    <a-spin v-if="loading" class="oa-task__state" />

    <a-result
      v-else-if="error"
      class="oa-task__state"
      status="error"
      title="任务加载失败"
      :sub-title="`${error}。请重试。`"
    >
      <template #extra><a-button type="primary" @click="emit('stale')">重新加载</a-button></template>
    </a-result>

    <a-empty v-else-if="!task" class="oa-task__state" description="选择左侧的一条任务查看详情" />

    <template v-else>
      <header class="oa-task__head">
        <h2 class="oa-task__title">{{ task.title }}</h2>
        <a-tag :color="status.color">{{ status.label }}</a-tag>
        <a-tag v-if="isTaskOverdue(task)" color="error">已过期</a-tag>
      </header>

      <div class="oa-task__body">
        <a-descriptions :column="2" size="small" class="oa-task__desc">
          <a-descriptions-item label="负责人">{{ task.assigneeName }}</a-descriptions-item>
          <a-descriptions-item label="发起人">{{ task.creatorId === myEmployeeId ? '我' : task.creatorId }}</a-descriptions-item>
          <a-descriptions-item label="截止日期">{{ task.dueDate ?? '未设置' }}</a-descriptions-item>
          <a-descriptions-item label="创建时间">{{ formatDateTimeText(task.createdAt) }}</a-descriptions-item>
        </a-descriptions>

        <h3 class="oa-task__section">任务描述</h3>
        <p v-if="task.description" class="oa-task__text">{{ task.description }}</p>
        <p v-else class="oa-task__text oa-task__text--empty">无描述</p>
      </div>

      <footer v-if="availability.actions.length" class="oa-task__foot">
        <template v-for="action in availability.actions" :key="action">
          <a-popconfirm
            v-if="action === 'COMPLETE' || action === 'CANCEL'"
            :title="action === 'CANCEL' ? '取消后该任务不能再推进，确认取消？' : '标记完成后不可再变更，确认完成？'"
            :ok-text="action === 'CANCEL' ? '取消任务' : '标记完成'"
            :ok-type="isDanger(action) ? 'danger' : 'default'"
            cancel-text="再想想"
            @confirm="act(targetStatus(action))"
          >
            <a-button
              :danger="isDanger(action)"
              :type="availability.primary === action ? 'primary' : 'default'"
              :loading="isActing(action)"
            >
              {{ WORK_TASK_ACTION_LABELS[action] }}
            </a-button>
          </a-popconfirm>

          <a-button
            v-else
            :type="availability.primary === action ? 'primary' : 'default'"
            :loading="isActing(action)"
            @click="act(targetStatus(action))"
          >
            {{ WORK_TASK_ACTION_LABELS[action] }}
          </a-button>
        </template>
      </footer>
    </template>
  </section>
</template>

<style scoped>
.oa-task {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}

.oa-task__state {
  flex: 1;
  padding: var(--oa-space-xl);
}

.oa-task__head {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  flex: none;
  padding: var(--oa-space) var(--oa-space-lg);
  border-bottom: 1px solid var(--oa-border-light);
}

.oa-task__title {
  margin: 0;
  font-size: var(--oa-font-card-title);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-task__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--oa-space-lg);
}

.oa-task__section {
  margin: var(--oa-space) 0 var(--oa-space-xs);
  font-size: var(--oa-font-small);
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-task__text {
  margin: 0;
  font-size: var(--oa-font-small);
  line-height: var(--oa-font-line-height);
  color: var(--oa-text);
  white-space: pre-wrap;
}

.oa-task__text--empty {
  color: var(--oa-text-quaternary);
}

.oa-task__foot {
  display: flex;
  justify-content: flex-end;
  gap: var(--oa-space-sm);
  flex: none;
  padding: var(--oa-space-sm) var(--oa-space-lg);
  border-top: 1px solid var(--oa-border-light);
}
</style>
