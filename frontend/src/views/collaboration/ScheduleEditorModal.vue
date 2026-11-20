<script setup lang="ts">
/**
 * 新建 / 编辑日程（居中弹窗）。
 *
 * 契约：`POST /schedules`、`PUT /schedules/{id}`。
 * - 时间字段是带 `+08:00` 偏移的 `OffsetDateTime`，所以日期与时刻分开选、再拼成 ISO 串；
 * - 结束时间必须晚于开始时间（本地先拦一次，服务端仍会再校验）；
 * - 编辑要带最新 `revision`，版本过期返回 409 —— 如实提示并让父组件重新拉取，不自动覆盖；
 * - 校验失败**不关闭弹窗**（先 `validate()`，失败直接返回）。
 */
import { computed, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { createSchedule, updateSchedule } from '../../api/personal-work'
import { ApiError } from '../../api/http'
import type { Schedule } from '../../types/personal-work'
import {
  SCHEDULE_DESCRIPTION_MAX,
  SCHEDULE_TITLE_MAX,
  isEndAfterStart,
  joinScheduleDateTime,
  splitScheduleDateTime,
} from '../../utils/collaboration'

const props = defineProps<{
  open: boolean
  /** null 表示新建 */
  schedule: Schedule | null
  /** 新建时的默认日期（通常是日历上选中的那天） */
  defaultDate: string
}>()

const emit = defineEmits<{
  'update:open': [open: boolean]
  saved: [schedule: Schedule]
  stale: []
}>()

const [messageApi, contextHolder] = message.useMessage()
const formRef = ref<FormInstance>()
const submitting = ref(false)

interface ScheduleForm {
  title: string
  description: string
  startDate?: string
  startTime?: string
  endDate?: string
  endTime?: string
}

const model = ref<ScheduleForm>({
  title: '',
  description: '',
  startDate: undefined,
  startTime: undefined,
  endDate: undefined,
  endTime: undefined,
})

const rules: Record<string, Rule[]> = {
  title: [
    { required: true, message: '请填写日程标题', trigger: 'blur' },
    { max: SCHEDULE_TITLE_MAX, message: `标题不能超过 ${SCHEDULE_TITLE_MAX} 个字符`, trigger: 'blur' },
  ],
  description: [{ max: SCHEDULE_DESCRIPTION_MAX, message: `描述不能超过 ${SCHEDULE_DESCRIPTION_MAX} 个字符`, trigger: 'blur' }],
  startDate: [{ required: true, message: '请选择开始日期', trigger: 'change' }],
  startTime: [{ required: true, message: '请选择开始时间', trigger: 'change' }],
  endDate: [{ required: true, message: '请选择结束日期', trigger: 'change' }],
  endTime: [{ required: true, message: '请选择结束时间', trigger: 'change' }],
}

const isEdit = computed(() => props.schedule !== null)

function reset() {
  const schedule = props.schedule
  if (schedule) {
    const start = splitScheduleDateTime(schedule.startAt)
    const end = splitScheduleDateTime(schedule.endAt)
    model.value = {
      title: schedule.title,
      description: schedule.description ?? '',
      startDate: start.date,
      startTime: start.time,
      endDate: end.date,
      endTime: end.time,
    }
    return
  }
  model.value = {
    title: '',
    description: '',
    startDate: props.defaultDate,
    startTime: '09:00',
    endDate: props.defaultDate,
    endTime: '10:00',
  }
}

watch(
  () => props.open,
  (open) => {
    if (!open) return
    reset()
    formRef.value?.clearValidate()
  },
)

function close() {
  emit('update:open', false)
}

function toIso(date: string | undefined, time: string | undefined): string | null {
  return date && time ? joinScheduleDateTime(date, time) : null
}

async function submit() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  const form = model.value
  const startAt = toIso(form.startDate, form.startTime)
  const endAt = toIso(form.endDate, form.endTime)
  if (!startAt || !endAt || submitting.value) return
  if (!isEndAfterStart(startAt, endAt)) {
    messageApi.error('结束时间必须晚于开始时间')
    return
  }

  submitting.value = true
  try {
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      startAt,
      endAt,
    }
    const saved = isEdit.value && props.schedule
      ? await updateSchedule(props.schedule.id, { ...payload, revision: props.schedule.revision })
      : await createSchedule(payload)
    emit('saved', saved)
    messageApi.success(isEdit.value ? '日程已保存' : '日程已创建')
    close()
  } catch (error) {
    messageApi.error(error instanceof ApiError ? error.message : '保存失败，请稍后重试')
    if (error instanceof ApiError && error.status === 409) emit('stale')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <contextHolder />
  <a-modal
    :open="open"
    :title="isEdit ? '编辑日程' : '新建日程'"
    :width="520"
    centered
    :mask-closable="!submitting"
    :confirm-loading="submitting"
    ok-text="保存"
    cancel-text="取消"
    @ok="submit"
    @cancel="close"
  >
    <a-form ref="formRef" :model="model" :rules="rules" layout="vertical">
      <a-form-item label="标题" name="title">
        <a-input v-model:value="model.title" :maxlength="SCHEDULE_TITLE_MAX" placeholder="例如：写测试报告" />
      </a-form-item>

      <a-row :gutter="12">
        <a-col :span="14">
          <a-form-item label="开始日期" name="startDate">
            <a-date-picker v-model:value="model.startDate" value-format="YYYY-MM-DD" :allow-clear="false" style="width: 100%" />
          </a-form-item>
        </a-col>
        <a-col :span="10">
          <a-form-item label="开始时间" name="startTime">
            <a-time-picker v-model:value="model.startTime" value-format="HH:mm" format="HH:mm" :minute-step="5" style="width: 100%" />
          </a-form-item>
        </a-col>
      </a-row>

      <a-row :gutter="12">
        <a-col :span="14">
          <a-form-item label="结束日期" name="endDate">
            <a-date-picker v-model:value="model.endDate" value-format="YYYY-MM-DD" :allow-clear="false" style="width: 100%" />
          </a-form-item>
        </a-col>
        <a-col :span="10">
          <a-form-item label="结束时间" name="endTime">
            <a-time-picker v-model:value="model.endTime" value-format="HH:mm" format="HH:mm" :minute-step="5" style="width: 100%" />
          </a-form-item>
        </a-col>
      </a-row>

      <a-form-item label="描述" name="description">
        <a-textarea
          v-model:value="model.description"
          :rows="3"
          :maxlength="SCHEDULE_DESCRIPTION_MAX"
          show-count
          placeholder="可选"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>
