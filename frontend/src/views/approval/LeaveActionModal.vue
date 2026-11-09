<script setup lang="ts">
/**
 * 审批动作弹窗：同意 / 驳回。
 *
 * 规则（**负责人已确认**）：
 * - **驳回意见必填，且不能为空白**；
 * - 同意意见选填；
 * - 长度上限等仍未与后端对齐，所以这里不设长度限制。
 *
 * 其他约定：
 * - 弹窗内表单校验失败时**不关闭弹窗**，把错误留在表单上（前端规范 §7）；
 * - 提交中禁用关闭与确认，避免重复提交；
 * - 组件只负责收集与校验输入，真正的提交由父组件完成（父组件据此重新读取列表与详情）。
 */
import { computed, nextTick, reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import { approvalActionLabel, validateApprovalComment } from '../../utils/leave'
import type { ApprovalActionKind } from '../../utils/leave'

const props = withDefaults(
  defineProps<{
    open: boolean
    action: ApprovalActionKind
    /** 提交中：禁用确认与关闭 */
    submitting?: boolean
    /** 确认区上方的对象说明，例如「技术部员工 · 事假 · 11-12 09:00 ~ 11-13 17:00」 */
    subject?: string
  }>(),
  { submitting: false, subject: '' },
)

const emit = defineEmits<{
  'update:open': [value: boolean]
  submit: [comment: string]
}>()

const formRef = ref<FormInstance>()
const formState = reactive({ comment: '' })

const isReject = computed(() => props.action === 'REJECT')
const isApprove = computed(() => props.action === 'APPROVE')
const title = computed(() => `${approvalActionLabel(props.action)}审批`)

const rules = computed(() => {
  const base = {
    comment: [] as Array<Record<string, unknown>>,
  }
  if (isReject.value) {
    base.comment = [
      { required: true, message: '驳回时必须填写审批意见', trigger: 'blur' as const },
      {
        // 与纯函数保持同一口径：空白字符不算填写
        validator: async () => {
          const text = validateApprovalComment('REJECT', formState.comment)
          return text ? Promise.reject(text) : Promise.resolve()
        },
        trigger: 'blur' as const,
      },
    ]
  }
  return base
})

watch(
  () => props.open,
  async (open) => {
    if (!open) return
    formState.comment = ''
    await nextTick()
    formRef.value?.clearValidate()
  },
)

function close() {
  if (props.submitting) return
  emit('update:open', false)
}

async function onConfirm() {
  if (props.submitting) return
  // 先跑规则校验；不通过就留在弹窗里，不向上抛 submit
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  const text = validateApprovalComment(props.action, formState.comment)
  if (text) return
  emit('submit', formState.comment.trim())
}
</script>

<template>
  <a-modal
    :open="open"
    :title="title"
    :confirm-loading="submitting"
    :ok-text="submitting ? '提交中…' : approvalActionLabel(action)"
    :ok-type="isReject ? 'danger' : 'primary'"
    :cancel-button-props="{ disabled: submitting }"
    :mask-closable="false"
    :closable="!submitting"
    @ok="onConfirm"
    @cancel="close"
    @update:open="emit('update:open', $event)"
  >
    <a-alert
      v-if="isReject"
      class="oa-action__tip"
      type="warning"
      show-icon
      message="驳回后申请人可以重新申请"
      description="请写清楚驳回原因，申请人需要据此修改后重新提交。"
    />
    <p v-if="subject" class="oa-action__subject">{{ subject }}</p>

    <a-form ref="formRef" :model="formState" :rules="rules" layout="vertical">
      <a-form-item :label="isReject ? '驳回意见（必填）' : '审批意见（选填）'" name="comment">
        <a-textarea
          v-model:value="formState.comment"
          :rows="4"
          :placeholder="isReject ? '请填写驳回原因，不能为空白' : '可填写审批意见，也可以留空'"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<style scoped>
.oa-action__tip {
  margin-bottom: var(--oa-space-sm);
}
.oa-action__subject {
  margin: 0 0 var(--oa-space-sm);
  color: var(--oa-text-secondary);
  font-size: var(--oa-font-small);
}
</style>
