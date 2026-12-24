<script setup lang="ts">
/**
 * 出差申请（`/apply/business-trip`）。
 *
 * 排版与「请假申请」(`LeaveApplyView.vue`) 对齐：单卡片表单 →
 * 两列起止时间 → 只读回显 → 事由 + 字数计数 → 底部主/次按钮。
 * **本文件不修改请假页面，也不复用请假的接口。**
 *
 * 接口以后端 `modules/travel` 为准，前端不改设计：
 * - `POST /v1/business-trips` 提交（`leave.submit`）；
 * - `requestId` 为规范小写 UUID，同内容重试返回原单（幂等）；
 * - 审批链由后端按 2026-11 审批路径规则解析（出差：直属负责人 → 总部负责人，按员工去重），
 *   前端不参与、也不假设层级数；页面只如实说明「审批人由服务端解析」；
 * - 后端**没有**出差的 preview 端点，所以本页**不放**「预计审批路径」区块 ——
 *   宁可不显示，也不编一个假节点（请假页那一块已按产品决定整块移除，两页现在一致）。
 *
 * 校验展示口径与请假页一致：
 * **字段级红字只在点过一次「提交申请」之后出现**（`submitAttempted` 闸门），进页面是干净的。
 * 实现方式是 `:help` / `:validate-status` 只绑定闸门后的 `fieldErrors`（显式累积的错误），
 * 不用「随时求值的天真校验结果」——否则空表单在首屏就会满屏红字；
 * 也不改 `a-form` 的 `validateTrigger`（默认 `change`，改掉会让提交时的整表校验失效）。
 */
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { FormInstance } from 'ant-design-vue'
import { message } from 'ant-design-vue'
import { submitBusinessTrip } from '../../api/travel'
import type { TripReceipt, TripSubmitRequest } from '../../types/travel'
import {
  CITY_SELECT_OPTIONS,
  OTHER_CITY_VALUE,
  TRIP_TYPE_OPTIONS,
  beijingNowWallClock,
  buildRequestId,
  classifyTravelError,
  durationHoursBetween,
  formatTripDuration,
  normalizeWall,
  toWholeHourPickerValue,
  utf8ByteLength,
  validateTripDraft,
  wallClockToWire,
} from '../../utils/travel'
import type { TravelErrorInfo } from '../../utils/travel'

defineOptions({ name: 'TripApplyView' })

const router = useRouter()

/* ------------------------------- 表单状态 ------------------------------- */

const formRef = ref<FormInstance>()

const draft = reactive({
  businessType: '',
  departureCity: '',
  destinationCity: '',
  startValue: '',
  endValue: '',
  estimatedAmount: null as number | string | null,
  purpose: '',
  remark: '',
})

/**
 * 城市是否处于「其他」手工输入模式。
 * 出差暂限定国内城市，清单外的城市走这里；提交的仍是城市名本身，后端字段本就是自由字符串。
 */
const customCity = reactive({ departure: false, destination: false })

const departureSelectValue = computed({
  get: () => (customCity.departure ? OTHER_CITY_VALUE : draft.departureCity),
  set: (value: string) => {
    customCity.departure = value === OTHER_CITY_VALUE
    draft.departureCity = value === OTHER_CITY_VALUE ? '' : (value ?? '')
    clearFieldError('departureCity')
  },
})

const destinationSelectValue = computed({
  get: () => (customCity.destination ? OTHER_CITY_VALUE : draft.destinationCity),
  set: (value: string) => {
    customCity.destination = value === OTHER_CITY_VALUE
    draft.destinationCity = value === OTHER_CITY_VALUE ? '' : (value ?? '')
    clearFieldError('destinationCity')
  },
})

/**
 * 字段级错误：**只在这里显式累积**。
 * 来源有两个：本地业务校验（提交时写入）与服务端 `data.fieldErrors`。
 * 它一开始是空的 —— 这是「进页面不飘红」的关键。
 */
const fieldErrors = ref<Record<string, string>>({})

const submitting = ref(false)
const receipt = ref<TripReceipt | null>(null)
const formAlert = ref<TravelErrorInfo | null>(null)

/**
 * 字段级红字的**唯一闸门**。
 * 只有用户点过一次「提交申请」之后才为 true；在此之前 `:help` / `:validate-status`
 * 一律拿到 `undefined`，没碰过的字段不会飘红。
 * 不用 `a-form` 的 `validateTrigger` 承担这件事 —— 它是 `change` 默认值，
 * 改了会让提交时的整表校验失效。
 */
const submitAttempted = ref(false)

/** 幂等键与其对应的表单快照：内容没变就沿用同一个 requestId */
let requestId = buildRequestId()
let requestSnapshot = ''

const startWall = computed(() => normalizeWall(draft.startValue))
const endWall = computed(() => normalizeWall(draft.endValue))

const durationHours = computed(() =>
  startWall.value && endWall.value ? durationHoursBetween(startWall.value, endWall.value) : 0,
)

const purposeBytes = computed(() => utf8ByteLength(draft.purpose))

/** 当前校验结果。**只用于写 fieldErrors 与做提交闸门，不直接参与渲染** */
function currentIssues() {
  return validateTripDraft(
    {
      businessType: draft.businessType,
      departureCity: draft.departureCity,
      destinationCity: draft.destinationCity,
      startWall: startWall.value,
      endWall: endWall.value,
      estimatedAmount: draft.estimatedAmount,
      purpose: draft.purpose,
    },
    beijingNowWallClock(),
  )
}

function setFieldError(field: string, text: string) {
  fieldErrors.value = { ...fieldErrors.value, [field]: text }
}

/** 用户改动某个字段后清掉它上面的旧原因，避免误导 */
function clearFieldError(field: string) {
  if (!fieldErrors.value[field]) return
  const next = { ...fieldErrors.value }
  delete next[field]
  fieldErrors.value = next
}

function clearAllFieldErrors() {
  fieldErrors.value = {}
}

/**
 * 日期控件产出的值一律收敛到整点。
 * 后端要求分/秒/纳秒必须为 0，而控件面板可能带着「当前分钟」作为初值；
 * 不收敛就会出现「输入框显示 17:00、实际提交 17:31」这种自相矛盾的体验。
 */
function onPickerChange(field: 'startValue' | 'endValue', value: string) {
  draft[field] = toWholeHourPickerValue(value)
  clearFieldError(field === 'startValue' ? 'startTime' : 'endTime')
}

/** 只允许选整点：把非 0 的分钟和秒全部禁掉 */
/**
 * 时间部分：只允许整点（分钟/秒必须为 0）；**今天已过去的钟点也直接禁掉**。
 *
 * 以前只有提交校验会拦「今天内已过去的钟点」，选择器里仍能点出来并确定；
 * 现在开始与结束两个选择器共用这一份规则，点不出来也就不会白填一遍。
 *
 * `current === null`（面板刚打开、还没选过日期）按「今天」处理：
 * 否则第一次打开面板时过去的整点根本禁不掉，用户仍能点中并确定。
 */
function disabledTime(current: { format: (token: string) => string } | null) {
  const nonZero = () => Array.from({ length: 60 }, (_, i) => i).filter((v) => v !== 0)
  const wholeHourOnly = { disabledMinutes: nonZero, disabledSeconds: nonZero }
  const day = current ? current.format('YYYY-MM-DD') : beijingToday.value
  if (day !== beijingToday.value) return wholeHourOnly
  const nowHour = Number(beijingNowWallClock().slice(11, 13))
  const hours = Array.from({ length: 24 }, (_, i) => i)
  return { ...wholeHourOnly, disabledHours: () => hours.filter((hour) => hour < nowHour) }
}

const beijingToday = computed(() => beijingNowWallClock().slice(0, 10))

/** 出差开始/结束时间都不能早于今天（后端还会精确到小时判断，这里只做粗筛） */
function disabledDate(current: { format: (token: string) => string }): boolean {
  if (!current) return false
  return current.format('YYYY-MM-DD') < beijingToday.value
}

/**
 * 业务规则校验器。
 * **空值直接放行** —— 空值由同一条 `a-form-item` 上的 `required` 规则负责，
 * 两个都报会得到两条重复提示。非空时才检查业务规则（整点、先后顺序、过去时间、长度）。
 */
function validatorFor(field: keyof ReturnType<typeof currentIssues>['errors'], isEmpty: () => boolean) {
  return {
    validator: async () => {
      if (isEmpty()) return Promise.resolve()
      const text = fieldErrors.value[field] ?? currentIssues().errors[field] ?? ''
      return text ? Promise.reject(text) : Promise.resolve()
    },
    trigger: ['blur', 'change'] as string[],
  }
}

const rules = computed(() => ({
  businessType: [{ required: true, message: '请选择出差类型', trigger: 'change' as const }],
  departureCity: [
    {
      required: true,
      message: customCity.departure ? '请输入出发城市名称' : '请选择出发城市',
      trigger: 'change' as const,
    },
    validatorFor('departureCity', () => !draft.departureCity.trim()),
  ],
  destinationCity: [
    {
      required: true,
      message: customCity.destination ? '请输入目的城市名称' : '请选择目的城市',
      trigger: 'change' as const,
    },
    validatorFor('destinationCity', () => !draft.destinationCity.trim()),
  ],
  startValue: [
    { required: true, message: '请选择开始时间', trigger: 'change' as const },
    validatorFor('startTime', () => !draft.startValue),
  ],
  endValue: [
    { required: true, message: '请选择结束时间', trigger: 'change' as const },
    validatorFor('endTime', () => !draft.endValue),
  ],
  estimatedAmount: [validatorFor('estimatedAmount', () => draft.estimatedAmount === null || draft.estimatedAmount === '')],
  purpose: [
    { required: true, message: '请填写出差事由', trigger: 'blur' as const },
    validatorFor('purpose', () => !draft.purpose.trim()),
  ],
}))

/* ------------------------------- 提交 ------------------------------- */

function snapshot(): string {
  return JSON.stringify([
    draft.businessType,
    draft.departureCity,
    draft.destinationCity,
    startWall.value,
    endWall.value,
    draft.estimatedAmount ?? null,
    draft.purpose,
    draft.remark,
  ])
}

async function onSubmit() {
  // 点过提交就打开字段红字闸门（必须在 validate() 之前），未点过则一律保持干净
  submitAttempted.value = true
  formAlert.value = null

  // 先把本地业务原因写进 fieldErrors，再交给 antd 校验：
  // 这样「从未被交互过」的字段在点提交后也会正确标红。
  const issues = currentIssues()
  fieldErrors.value = { ...fieldErrors.value, ...issues.errors }

  try {
    await formRef.value?.validate()
  } catch {
    // antd 已把原因渲染在对应字段下方，不再叠加全局提示
    return
  }
  if (!issues.ok) {
    formAlert.value = { scope: 'field', title: '填写内容有误', detail: '请按提示修正标红的字段后重新提交。' }
    return
  }

  // 内容变了就换新幂等键；没变则沿用，让重试命中后端已有的单据
  const current = snapshot()
  if (current !== requestSnapshot) {
    requestId = buildRequestId()
    requestSnapshot = current
  }

  const payload: TripSubmitRequest = {
    businessType: draft.businessType as TripSubmitRequest['businessType'],
    departureCity: draft.departureCity.trim(),
    destinationCity: draft.destinationCity.trim(),
    startTime: wallClockToWire(startWall.value),
    endTime: wallClockToWire(endWall.value),
    purpose: draft.purpose.trim(),
    requestId,
  }
  if (draft.estimatedAmount !== null && String(draft.estimatedAmount) !== '') {
    payload.estimatedAmount = Number(draft.estimatedAmount)
  }
  if (draft.remark.trim()) payload.remark = draft.remark.trim()

  submitting.value = true
  try {
    receipt.value = await submitBusinessTrip(payload)
    message.success('申请已提交')
  } catch (error) {
    const info = classifyTravelError(error)
    if (info.fieldErrors) fieldErrors.value = { ...fieldErrors.value, ...info.fieldErrors }
    formAlert.value = info
  } finally {
    submitting.value = false
  }
}

function resetForAnother() {
  receipt.value = null
  clearAllFieldErrors()
  // 新的一张空表单：闸门也复位，上一笔的红字不带过来
  submitAttempted.value = false
  formAlert.value = null
  formRef.value?.resetFields()
  Object.assign(draft, {
    businessType: '',
    departureCity: '',
    destinationCity: '',
    startValue: '',
    endValue: '',
    estimatedAmount: null,
    purpose: '',
    remark: '',
  })
  customCity.departure = false
  customCity.destination = false
  requestSnapshot = ''
}
</script>

<template>
  <section class="oa-trip">

    <!-- 提交成功 -->
    <a-card v-if="receipt" class="oa-trip__card" :bordered="false">
      <a-result
        status="success"
        title="出差申请已提交"
        :sub-title="`申请编号：${receipt.applicationId}`"
      >
        <template #extra>
          <a-space>
            <a-button type="primary" @click="resetForAnother">再填一笔</a-button>
            <a-button @click="router.push('/approvals/mine')">查看我的申请</a-button>
          </a-space>
        </template>
      </a-result>
    </a-card>

    <!-- 表单 -->
    <a-card v-else class="oa-trip__card" :bordered="false">
      <a-alert
        v-if="formAlert"
        class="oa-trip__alert"
        type="error"
        show-icon
        :message="formAlert.title"
        :description="formAlert.detail"
      />

      <a-form ref="formRef" :model="draft" :rules="rules" layout="vertical" @finish="onSubmit">
        <a-form-item label="出差类型" name="businessType" required :help="submitAttempted ? fieldErrors.businessType : undefined" :validate-status="submitAttempted && fieldErrors.businessType ? 'error' : undefined">
          <a-radio-group
            v-model:value="draft.businessType"
            button-style="solid"
            @change="clearFieldError('businessType')"
          >
            <a-radio-button v-for="option in TRIP_TYPE_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </a-radio-button>
          </a-radio-group>
        </a-form-item>

        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item
              label="出发城市"
              name="departureCity"
              required
              :help="submitAttempted ? fieldErrors.departureCity : undefined"
              :validate-status="submitAttempted && fieldErrors.departureCity ? 'error' : undefined"
            >
              <a-select
                v-model:value="departureSelectValue"
                class="oa-trip__city"
                show-search
                allow-clear
                option-filter-prop="label"
                :options="CITY_SELECT_OPTIONS as unknown as { value: string; label: string }[]"
                placeholder="请选择出发城市"
              />
              <a-input
                v-if="customCity.departure"
                v-model:value="draft.departureCity"
                class="oa-trip__city-input"
                placeholder="请输入出发城市名称"
                :maxlength="64"
                @change="clearFieldError('departureCity')"
              />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item
              label="目的城市"
              name="destinationCity"
              required
              :help="submitAttempted ? fieldErrors.destinationCity : undefined"
              :validate-status="submitAttempted && fieldErrors.destinationCity ? 'error' : undefined"
            >
              <a-select
                v-model:value="destinationSelectValue"
                class="oa-trip__city"
                show-search
                allow-clear
                option-filter-prop="label"
                :options="CITY_SELECT_OPTIONS as unknown as { value: string; label: string }[]"
                placeholder="请选择目的城市"
              />
              <a-input
                v-if="customCity.destination"
                v-model:value="draft.destinationCity"
                class="oa-trip__city-input"
                placeholder="请输入目的城市名称"
                :maxlength="64"
                @change="clearFieldError('destinationCity')"
              />
            </a-form-item>
          </a-col>
        </a-row>

        <a-row :gutter="16">
          <a-col :span="12">
            <a-form-item
              label="开始时间"
              name="startValue"
              required
              :help="submitAttempted ? fieldErrors.startTime : undefined"
              :validate-status="submitAttempted && fieldErrors.startTime ? 'error' : undefined"
            >
              <a-date-picker
                v-model:value="draft.startValue"
                class="oa-trip__picker"
                :show-time="{ format: 'HH:mm', minuteStep: 60 }"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DD HH:mm:ss"
                :disabled-date="disabledDate"
                :disabled-time="disabledTime"
                placeholder="选择开始时间（整点）"
                @change="onPickerChange('startValue', $event)"
              />
            </a-form-item>
          </a-col>
          <a-col :span="12">
            <a-form-item
              label="结束时间"
              name="endValue"
              required
              :help="submitAttempted ? fieldErrors.endTime : undefined"
              :validate-status="submitAttempted && fieldErrors.endTime ? 'error' : undefined"
            >
              <a-date-picker
                v-model:value="draft.endValue"
                class="oa-trip__picker"
                :show-time="{ format: 'HH:mm', minuteStep: 60 }"
                format="YYYY-MM-DD HH:mm"
                value-format="YYYY-MM-DD HH:mm:ss"
                :disabled-date="disabledDate"
                :disabled-time="disabledTime"
                placeholder="选择结束时间（整点）"
                @change="onPickerChange('endValue', $event)"
              />
            </a-form-item>
          </a-col>
        </a-row>

        <a-form-item label="出差时长">
          <div class="oa-trip__duration">
            <strong>{{ formatTripDuration(durationHours) }}</strong>
            <span class="oa-trip__hint">
              按起止时间之间的自然小时计算{{ durationHours ? `（约 ${durationHours} 小时）` : '' }}；最终以服务端返回为准。
            </span>
          </div>
        </a-form-item>

        <a-form-item
          label="预计金额"
          name="estimatedAmount"
          :help="submitAttempted ? fieldErrors.estimatedAmount : undefined"
          :validate-status="submitAttempted && fieldErrors.estimatedAmount ? 'error' : undefined"
        >
          <a-input-number
            v-model:value="draft.estimatedAmount"
            :min="0"
            :precision="2"
            placeholder="选填，最多 2 位小数"
            class="oa-trip__amount"
            @change="clearFieldError('estimatedAmount')"
          />
          <span class="oa-trip__hint">用于审批参考，不做报销依据。</span>
        </a-form-item>

        <a-form-item
          label="出差事由"
          name="purpose"
          required
          :help="submitAttempted ? fieldErrors.purpose : undefined"
          :validate-status="submitAttempted && fieldErrors.purpose ? 'error' : undefined"
        >
          <a-textarea
            v-model:value="draft.purpose"
            :rows="4"
            placeholder="请说明出差目的与安排"
            @change="clearFieldError('purpose')"
          />
          <div class="oa-trip__counter">
            {{ purposeBytes }} 字节
            <span class="oa-trip__hint">（按 UTF-8 字节计，上限 65535）</span>
          </div>
        </a-form-item>

        <a-form-item label="备注" name="remark">
          <a-textarea v-model:value="draft.remark" :rows="2" placeholder="选填：同行人、交通方式等补充信息" />
        </a-form-item>

        <a-form-item>
          <a-space>
            <a-button type="primary" html-type="submit" :loading="submitting">提交申请</a-button>
            <a-button :disabled="submitting" @click="router.push('/apply')">返回</a-button>
          </a-space>
          <div v-if="submitting" class="oa-trip__hint">正在提交，请勿重复点击。</div>
        </a-form-item>
      </a-form>
    </a-card>
  </section>
</template>

<style scoped>
.oa-trip {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space);
}
/* 表单错误/冲突提示条（顶部那条「时段规则」说明已按用户要求移除） */
.oa-trip__alert {
  margin-bottom: var(--oa-space-sm);
}
.oa-trip__card {
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
}
.oa-trip__picker,
.oa-trip__amount,
.oa-trip__city {
  width: 100%;
}
.oa-trip__city-input {
  margin-top: var(--oa-space-xs);
}
.oa-trip__duration {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.oa-trip__hint {
  color: var(--oa-text-tertiary);
  font-size: var(--oa-font-small);
}
.oa-trip__counter {
  margin-top: 4px;
  text-align: right;
  font-size: var(--oa-font-small);
  color: var(--oa-text-secondary);
}
</style>
