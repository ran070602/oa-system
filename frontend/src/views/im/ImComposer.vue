<script setup lang="ts">
/**
 * 即时通讯的输入区。
 *
 * 交互口径（已与用户确认）：
 * - **Enter 发送、Shift + Enter 换行**；
 * - 界面上只留占位「输入消息」与字数，不展示发送/重试/撤回规则；
 * - 字数按 **Unicode 码点**校验（契约：最多 2000 个码点），不用 antd 的 maxlength ——
 *   它按 UTF-16 长度截断，emoji 会被提前拦下；这里在发送时校验并给出明确原因。
 */
import { computed, ref } from 'vue'
import { message } from 'ant-design-vue'
import { IM_CONTENT_MAX_CODE_POINTS, codePointLength, isBlankContent } from '../../utils/im'

const props = withDefaults(defineProps<{ disabled?: boolean }>(), { disabled: false })
const emit = defineEmits<{ send: [content: string] }>()

const draft = ref('')
const sending = ref(false)

const used = computed(() => codePointLength(draft.value))
const overLimit = computed(() => used.value > IM_CONTENT_MAX_CODE_POINTS)

async function submit() {
  if (props.disabled || sending.value) return
  const content = draft.value
  if (isBlankContent(content)) {
    message.warning('请输入消息内容')
    return
  }
  if (overLimit.value) {
    message.warning(`消息最多 ${IM_CONTENT_MAX_CODE_POINTS} 个字符（当前 ${used.value}）`)
    return
  }

  sending.value = true
  emit('send', content)
  // 发送是乐观的：失败的消息会留在消息流里并提供重试，所以这里不必等结果才清空草稿
  draft.value = ''
  sending.value = false
}

/** Enter 发送、Shift + Enter 换行 */
function onPressEnter(event: KeyboardEvent) {
  if (event.shiftKey) return
  event.preventDefault()
  void submit()
}
</script>

<template>
  <div class="oa-im-composer">
    <a-textarea
      v-model:value="draft"
      class="oa-im-composer__input"
      :rows="3"
      :disabled="disabled"
      placeholder="输入消息"
      @press-enter="onPressEnter"
    />
    <div class="oa-im-composer__bar">
      <span class="oa-im-composer__count" :class="{ 'oa-im-composer__count--over': overLimit }">
        {{ used }} / {{ IM_CONTENT_MAX_CODE_POINTS }}
      </span>
      <a-button type="primary" :disabled="disabled" :loading="sending" @click="submit">发送</a-button>
    </div>
  </div>
</template>

<style scoped>
.oa-im-composer {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: var(--oa-space-sm);
  padding: var(--oa-space) var(--oa-space-lg) var(--oa-space-md);
  border-top: 1px solid var(--oa-border-light);
}

.oa-im-composer__input {
  resize: none;
}

.oa-im-composer__bar {
  display: flex;
  align-items: center;
  gap: var(--oa-space);
}

.oa-im-composer__count {
  font-size: var(--oa-font-caption);
  color: var(--oa-text-tertiary);
}

.oa-im-composer__count--over {
  color: var(--oa-semantic-error);
}

/* 发送按钮是该区域唯一的 primary，固定在右侧 */
.oa-im-composer__bar :deep(.ant-btn) {
  margin-left: auto;
}
</style>
