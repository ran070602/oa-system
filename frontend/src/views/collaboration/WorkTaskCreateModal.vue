<script setup lang="ts">
/**
 * 新建协作任务（居中弹窗）。
 *
 * 契约：`POST /work-tasks`，只可派给**本人或启用账号的在职直属下属**，
 * 标题必填且最多 160 字符，描述最多 4000 字符，截止日期可省略。
 *
 * 负责人候选来自只读接口 `GET /work-tasks/assignees`（本人排在第一位）。
 * 该接口尚未部署时返回 404：此时降级为「只能派给自己」并显式说明，
 * 而不是把通讯录全量列表塞进下拉让人选到必然 403 的人。
 *
 * 校验失败**不关闭弹窗**：`submit` 里先 `validate()`，失败直接返回，错误留在表单上。
 */
import { computed, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { createWorkTask, getWorkTaskAssignees } from '../../api/collaboration'
import { ApiError } from '../../api/http'
import { useAuthStore } from '../../stores/auth'
import type { WorkTask, WorkTaskAssignee } from '../../types/collaboration'
import { TASK_DESCRIPTION_MAX, TASK_TITLE_MAX, todayDate } from '../../utils/collaboration'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{
  'update:open': [open: boolean]
  created: [task: WorkTask]
}>()

const auth = useAuthStore()
const [messageApi, contextHolder] = message.useMessage()

const formRef = ref<FormInstance>()
const assignees = ref<WorkTaskAssignee[]>([])
const assigneesLoading = ref(false)
const assigneeFallback = ref(false)
const submitting = ref(false)

const model = ref<{ assigneeId?: string; title: string; description: string; dueDate?: string }>({
  assigneeId: undefined,
  title: '',
  description: '',
  dueDate: undefined,
})

const rules: Record<string, Rule[]> = {
  assigneeId: [{ required: true, message: '请选择负责人', trigger: 'change' }],
  title: [
    { required: true, message: '请填写任务标题', trigger: 'blur' },
    { max: TASK_TITLE_MAX, message: `标题不能超过 ${TASK_TITLE_MAX} 个字符`, trigger: 'blur' },
  ],
  description: [{ max: TASK_DESCRIPTION_MAX, message: `描述不能超过 ${TASK_DESCRIPTION_MAX} 个字符`, trigger: 'blur' }],
}

const selfAssignee = computed<WorkTaskAssignee>(() => ({
  id: String(auth.currentUser?.employeeId ?? ''),
  employeeNo: auth.currentUser?.employeeNo,
  name: auth.currentUser?.name ?? '我',
  departmentName: null,
}))

const options = computed(() =>
  assignees.value.map((item) => ({
    value: item.id,
    label: item.departmentName ? `${item.name}（${item.departmentName}）` : item.name,
  })),
)

function reset() {
  model.value = { assigneeId: selfAssignee.value.id || undefined, title: '', description: '', dueDate: undefined }
  formRef.value?.clearValidate()
}

/** 打开时拉取候选；接口不可用时降级为仅本人 */
async function loadAssignees() {
  assigneesLoading.value = true
  assigneeFallback.value = false
  try {
    const list = await getWorkTaskAssignees()
    assignees.value = list.length ? list : [selfAssignee.value]
    assigneeFallback.value = list.length === 0
  } catch {
    assignees.value = [selfAssignee.value]
    assigneeFallback.value = true
  } finally {
    assigneesLoading.value = false
    if (!model.value.assigneeId) model.value.assigneeId = assignees.value[0]?.id
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    reset()
    void loadAssignees()
  },
)

function close() {
  emit('update:open', false)
}

async function submit() {
  try {
    await formRef.value?.validate()
  } catch {
    // 校验失败：留在弹窗上，错误由表单项自己展示
    return
  }
  const assigneeId = model.value.assigneeId
  if (!assigneeId || submitting.value) return
  if ((model.value.dueDate ?? '') && (model.value.dueDate ?? '') < todayDate()) {
    messageApi.error('截止日期不能早于今天')
    return
  }
  submitting.value = true
  try {
    const task = await createWorkTask({
      assigneeId,
      title: model.value.title.trim(),
      description: model.value.description.trim(),
      dueDate: model.value.dueDate ?? null,
    })
    emit('created', task)
    messageApi.success('任务已创建')
    close()
  } catch (error) {
    // 403 的语义是「不可指派给这个人」，服务端原话比前端猜测更准确
    messageApi.error(error instanceof ApiError ? error.message : '创建失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <contextHolder />
  <a-modal
    :open="open"
    title="新建协作任务"
    :width="560"
    centered
    :mask-closable="!submitting"
    :confirm-loading="submitting"
    ok-text="创建任务"
    cancel-text="取消"
    @ok="submit"
    @cancel="close"
  >
    <a-alert
      v-if="assigneeFallback"
      class="oa-task-create__alert"
      type="info"
      show-icon
      message="负责人候选暂时不可用，只能派给自己"
    />

    <a-form ref="formRef" :model="model" :rules="rules" layout="vertical">
      <a-form-item label="负责人" name="assigneeId">
        <a-select
          v-model:value="model.assigneeId"
          :options="options"
          :loading="assigneesLoading"
          placeholder="选择负责人"
          show-search
          option-filter-prop="label"
        />
      </a-form-item>

      <a-form-item label="任务标题" name="title">
        <a-input v-model:value="model.title" :maxlength="TASK_TITLE_MAX" placeholder="一句话说清要做什么" />
      </a-form-item>

      <a-form-item label="任务描述" name="description">
        <a-textarea
          v-model:value="model.description"
          :rows="4"
          :maxlength="TASK_DESCRIPTION_MAX"
          show-count
          placeholder="补充验收标准、背景或注意事项"
        />
      </a-form-item>

      <a-form-item label="截止日期" name="dueDate">
        <a-date-picker v-model:value="model.dueDate" value-format="YYYY-MM-DD" style="width: 100%" />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<style scoped>
.oa-task-create__alert {
  margin-bottom: var(--oa-space);
}
</style>
