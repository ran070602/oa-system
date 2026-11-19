<script setup lang="ts">
/**
 * 个人中心。
 *
 * 数据来源是**后端契约**（`docs/api/personal-center-v1.md`）：
 * - `GET /api/v1/auth/profile` 取本人资料（含联系方式、直属负责人、入职日期）；
 * - `POST /api/v1/auth/password` 修改本人密码。
 *
 * 三条硬规则：
 * 1. 契约里可空的字段一律如实显示「未维护」，**不编造、不用别的字段顶替**。
 *    尤其直属负责人：契约明确禁止用部门负责人或审批人代填。
 * 2. 联系方式本批**只提供读取**，所以手机 / 邮箱是只读展示，不给「绑定」入口。
 * 3. 改密成功后服务端已撤销全部会话，本机令牌必须立刻丢弃并要求重新登录。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { LockOutlined, MailOutlined, PhoneOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { useAuthStore } from '../../stores/auth'
import * as authApi from '../../api/auth'
import { broadcastLogout } from '../../utils/auth-sync'
import OaPageHero from '../../components/OaPageHero.vue'
import {
  MISSING_LABEL,
  classifyPasswordError,
  classifyProfileError,
  displayHireDate,
  displayOrMissing,
  hasPasswordErrors,
  validatePasswordChange,
} from '../../utils/profile'
import type { PasswordChangeErrors, ProfileErrorInfo } from '../../utils/profile'
import type { EmployeeProfile } from '../../types/auth'

const auth = useAuthStore()
const router = useRouter()

type SectionKey = 'basic' | 'security'
const activeSection = ref<SectionKey>('basic')

const roleLabels: Record<string, string> = {
  EMPLOYEE: '普通员工',
  APPROVER: '审批人',
  SYSTEM_ADMIN: '系统管理员',
}

const roleText = computed(() =>
  (auth.currentUser?.roles ?? []).map((role) => roleLabels[role] ?? role).join(' · '),
)

/* --------------------------------- 本人资料 -------------------------------- */

const profile = ref<EmployeeProfile | null>(null)
const loading = ref(false)
const errorInfo = ref<ProfileErrorInfo | null>(null)

async function load() {
  const token = auth.token
  if (!token) return
  loading.value = true
  errorInfo.value = null
  try {
    profile.value = await authApi.getProfile(token)
  } catch (error) {
    profile.value = null
    errorInfo.value = classifyProfileError(error)
  } finally {
    loading.value = false
  }
}

onMounted(load)

/** 身份卡在资料到达前先用会话里的姓名/工号撑住，避免整页空白 */
const displayName = computed(() => profile.value?.name ?? auth.currentUser?.name ?? '')
const displayEmployeeNo = computed(() => profile.value?.employeeNo ?? auth.currentUser?.employeeNo ?? '')
/**
 * 部门 / 岗位在资料接口失败时回落到会话里的值：
 * `/auth/me` 已经带着这两个字段，它们是同一份真实数据，不算替身。
 */
const departmentText = computed(
  () => displayOrMissing(profile.value?.departmentName ?? auth.currentUser?.departmentName),
)
const positionText = computed(
  () => displayOrMissing(profile.value?.positionName ?? auth.currentUser?.positionName),
)
const departmentCode = computed(() => displayOrMissing(profile.value?.departmentCode))
const managerName = computed(() => displayOrMissing(profile.value?.directManagerName))
const managerNo = computed(() => displayOrMissing(profile.value?.directManagerEmployeeNo))
const hireDateText = computed(() => displayHireDate(profile.value?.hireDate))
const phoneText = computed(() => displayOrMissing(profile.value?.phone))
const emailText = computed(() => displayOrMissing(profile.value?.email))

/**
 * 「账号与安全」里的联系方式状态。
 *
 * **不能用 `phoneText`**：资料还没加载到时它也是「未维护」，那会把「没取到」说成
 * 「员工没有维护手机号」—— 两件事完全不同，必须分开说。
 */
function loadedOr(value: string | null | undefined): string {
  if (!profile.value) return '资料未加载'
  return displayOrMissing(value)
}
const phoneStateText = computed(() => loadedOr(profile.value?.phone))
const emailStateText = computed(() => loadedOr(profile.value?.email))

/** 只有后端真的返回了值才展示代码徽标；未维护时不要渲染出一个空徽标 */
const hasDepartmentCode = computed(() => Boolean(profile.value?.departmentCode))
const hasManagerNo = computed(() => Boolean(profile.value?.directManagerEmployeeNo))

/* --------------------------------- 修改密码 -------------------------------- */

const passwordOpen = ref(false)
const submitting = ref(false)
const fieldErrors = ref<PasswordChangeErrors>({})
const submitError = ref('')

const form = reactive({ currentPassword: '', newPassword: '', confirmPassword: '' })

function openPassword() {
  form.currentPassword = ''
  form.newPassword = ''
  form.confirmPassword = ''
  fieldErrors.value = {}
  submitError.value = ''
  passwordOpen.value = true
}

function closePassword() {
  if (submitting.value) return
  passwordOpen.value = false
}

/** 会话已失效时的统一收尾：清本机登录态、通知其他标签页、回登录页 */
async function leaveToLogin() {
  auth.expireSession()
  broadcastLogout()
  await router.push('/login')
}

async function submitPassword() {
  // 后端对不合规输入统一抛裸 400（不说是哪条），所以字段级提示必须由客户端校验给出
  const errors = validatePasswordChange({ ...form })
  fieldErrors.value = errors
  submitError.value = ''
  if (hasPasswordErrors(errors)) return

  const token = auth.token
  if (!token) {
    submitError.value = '登录状态已失效，请重新登录'
    return
  }

  submitting.value = true
  try {
    await authApi.changePassword(token, { ...form })
    passwordOpen.value = false
    message.success('密码已修改，请重新登录')
    // 服务端已在同一事务里撤销该账号的全部会话，本机令牌已经没有意义
    await leaveToLogin()
  } catch (error) {
    const failure = classifyPasswordError(error)
    if (failure.field) {
      fieldErrors.value = { ...fieldErrors.value, [failure.field]: failure.message }
    } else {
      submitError.value = failure.message
    }
    if (failure.sessionExpired) {
      message.warning(failure.message)
      passwordOpen.value = false
      await leaveToLogin()
    }
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="oa-profile">
    <OaPageHero title="个人中心" subtitle="查看你的账号资料与安全设置" />

    <a-empty
      v-if="!auth.isAuthenticated"
      class="oa-profile__empty"
      description="登录会话尚未就绪，请重新登录后再试"
    />

    <div v-else class="oa-profile__body">
      <!-- 身份卡：只有身份，不承载分区菜单 -->
      <section class="oa-profile__identity">
        <span class="oa-profile__avatar">{{ displayName.slice(0, 1) }}</span>
        <div class="oa-profile__idtext">
          <div class="oa-profile__nameline">
            <strong class="oa-profile__name">{{ displayName }}</strong>
            <a-tag v-if="roleText" color="blue">{{ roleText }}</a-tag>
          </div>
          <span class="oa-profile__meta">{{ departmentText }} · {{ positionText }}</span>
        </div>
        <div class="oa-profile__idno">
          <span class="oa-profile__label">工号</span>
          <strong class="oa-profile__idno-value">{{ displayEmployeeNo }}</strong>
        </div>
      </section>

      <!-- 内容卡：基本信息 / 账号与安全 两个分区，标签就在这张卡的顶部 -->
      <a-card class="oa-profile__card" :bordered="false" :body-style="{ padding: '0 24px 24px' }">
        <a-tabs v-model:activeKey="activeSection">
          <a-tab-pane key="basic" tab="基本信息">
            <a-spin :spinning="loading">
              <!-- 接口未接通 / 无权限 / 会话失效：如实说明，不显示成空资料 -->
              <div v-if="errorInfo" class="oa-profile__state">
                <a-alert
                  :type="errorInfo.scope === 'permission' ? 'warning' : 'error'"
                  show-icon
                  :message="errorInfo.title"
                  :description="errorInfo.detail"
                />
                <a-button class="oa-profile__state-action" @click="load">
                  <ReloadOutlined /> 重新加载
                </a-button>
                <a-button
                  v-if="errorInfo.scope === 'unauthenticated'"
                  class="oa-profile__state-action"
                  type="primary"
                  @click="leaveToLogin"
                >
                  重新登录
                </a-button>
              </div>

              <template v-else-if="profile">
                <h3 class="oa-profile__section">组织信息</h3>
                <div class="oa-profile__grid">
                  <div class="oa-profile__field">
                    <span class="oa-profile__label">部门</span>
                    <span class="oa-profile__value">
                      {{ departmentText }}
                      <span v-if="hasDepartmentCode" class="oa-profile__code">{{ departmentCode }}</span>
                    </span>
                  </div>
                  <div class="oa-profile__field">
                    <span class="oa-profile__label">岗位</span>
                    <span class="oa-profile__value">{{ positionText }}</span>
                  </div>
                  <div class="oa-profile__field">
                    <span class="oa-profile__label">直属负责人</span>
                    <span class="oa-profile__value" :class="{ 'oa-profile__missing': !profile.directManagerName }">
                      {{ managerName }}
                      <span v-if="hasManagerNo" class="oa-profile__code">{{ managerNo }}</span>
                    </span>
                  </div>
                  <div class="oa-profile__field">
                    <span class="oa-profile__label">入职时间</span>
                    <span class="oa-profile__value" :class="{ 'oa-profile__missing': !profile.hireDate }">
                      {{ hireDateText }}
                    </span>
                  </div>
                </div>

                <div class="oa-profile__divider"></div>

                <h3 class="oa-profile__section">联系方式</h3>
                <div class="oa-profile__grid">
                  <div class="oa-profile__field">
                    <span class="oa-profile__label">手机号</span>
                    <span class="oa-profile__value" :class="{ 'oa-profile__missing': !profile.phone }">
                      {{ phoneText }}
                    </span>
                  </div>
                  <div class="oa-profile__field">
                    <span class="oa-profile__label">邮箱</span>
                    <span class="oa-profile__value" :class="{ 'oa-profile__missing': !profile.email }">
                      {{ emailText }}
                    </span>
                  </div>
                </div>

                <p class="oa-profile__note">
                  直属负责人取自员工的显式汇报关系，未配置或负责人已离职时显示「{{ MISSING_LABEL }}」，
                  不会用部门负责人或审批人代填；联系方式与组织通讯录同源，本批只提供读取。
                </p>
              </template>
            </a-spin>
          </a-tab-pane>

          <a-tab-pane key="security" tab="账号与安全">
            <div class="oa-profile__row">
              <span class="oa-profile__row-icon"><LockOutlined /></span>
              <div class="oa-profile__row-main">
                <div class="oa-profile__row-title">登录密码</div>
                <div class="oa-profile__row-desc">
                  已设置。修改后本机与其他设备的登录状态都会失效，需要用新密码重新登录。
                </div>
              </div>
              <a-button type="primary" ghost size="small" @click="openPassword">修改密码</a-button>
            </div>

            <div class="oa-profile__row">
              <span class="oa-profile__row-icon"><PhoneOutlined /></span>
              <div class="oa-profile__row-main">
                <div class="oa-profile__row-title">绑定手机</div>
                <div class="oa-profile__row-desc">用于接收审批通知与找回密码。本批只提供读取。</div>
              </div>
              <span class="oa-profile__row-state" :class="{ 'oa-profile__missing': profile && !profile.phone }">
                {{ phoneStateText }}
              </span>
            </div>

            <div class="oa-profile__row">
              <span class="oa-profile__row-icon"><MailOutlined /></span>
              <div class="oa-profile__row-main">
                <div class="oa-profile__row-title">绑定邮箱</div>
                <div class="oa-profile__row-desc">用于接收系统通知。本批只提供读取。</div>
              </div>
              <span class="oa-profile__row-state" :class="{ 'oa-profile__missing': profile && !profile.email }">
                {{ emailStateText }}
              </span>
            </div>

            <p v-if="!profile" class="oa-profile__note">
              资料尚未加载时无法显示联系方式，请先切回「基本信息」确认资料接口状态。
            </p>
          </a-tab-pane>
        </a-tabs>
      </a-card>
    </div>

    <!-- 修改密码：三项必填，字段级提示一律走校验态，不用 FormInstance 命令式 API -->
    <a-modal
      :open="passwordOpen"
      title="修改登录密码"
      :confirm-loading="submitting"
      ok-text="确认修改"
      cancel-text="取消"
      @ok="submitPassword"
      @cancel="closePassword"
    >
      <a-alert
        v-if="submitError"
        class="oa-profile__modal-alert"
        type="error"
        show-icon
        :message="submitError"
      />

      <a-form layout="vertical">
        <a-form-item
          label="当前密码"
          required
          :validate-status="fieldErrors.currentPassword ? 'error' : undefined"
          :help="fieldErrors.currentPassword"
        >
          <a-input-password
            v-model:value="form.currentPassword"
            autocomplete="current-password"
            placeholder="请输入当前使用的密码"
          />
        </a-form-item>

        <a-form-item
          label="新密码"
          required
          :validate-status="fieldErrors.newPassword ? 'error' : undefined"
          :help="fieldErrors.newPassword"
        >
          <a-input-password
            v-model:value="form.newPassword"
            autocomplete="new-password"
            placeholder="至少 15 个字符"
          />
        </a-form-item>

        <a-form-item
          label="确认新密码"
          required
          :validate-status="fieldErrors.confirmPassword ? 'error' : undefined"
          :help="fieldErrors.confirmPassword"
        >
          <a-input-password
            v-model:value="form.confirmPassword"
            autocomplete="new-password"
            placeholder="请再次输入新密码"
          />
        </a-form-item>
      </a-form>

      <ul class="oa-profile__rules">
        <li>至少 15 个字符（按 Unicode 字符计，UTF-8 编码最多 72 字节）</li>
        <li>不能与当前密码相同</li>
        <li>两次输入的新密码必须一致</li>
      </ul>

      <!-- 后果必须写在弹窗里：此时安全卡被遮罩挡住，光靠行内说明用户看不到 -->
      <a-alert
        class="oa-profile__modal-warning"
        type="warning"
        show-icon
        message="修改成功后，本机与其他设备的登录状态都会失效，需要用新密码重新登录。"
      />
    </a-modal>
  </div>
</template>

<style scoped>
.oa-profile { display: flex; flex-direction: column; gap: var(--oa-content-gap); }

.oa-profile__empty {
  padding: 48px 0;
  background: var(--oa-bg-container);
  border-radius: var(--oa-radius-lg);
}

.oa-profile__body { display: flex; flex-direction: column; gap: var(--oa-content-gap); }

/* 身份卡 */
.oa-profile__identity {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
  box-shadow: var(--oa-card-shadow);
}

.oa-profile__avatar {
  display: grid;
  place-items: center;
  flex: none;
  width: 54px;
  height: 54px;
  font-size: 22px;
  font-weight: 600;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 50%;
}

.oa-profile__idtext { min-width: 0; }
.oa-profile__nameline { display: flex; align-items: center; gap: 8px; }
.oa-profile__name { font-size: 18px; color: var(--oa-text-strong); }
.oa-profile__meta { font-size: 13px; color: var(--oa-text-secondary); }

.oa-profile__idno { margin-left: auto; text-align: right; }
.oa-profile__idno-value { font-size: 15px; color: var(--oa-text-strong); }

/* 内容卡与标签 */
.oa-profile__card {
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
  box-shadow: var(--oa-card-shadow);
}

.oa-profile__card :deep(.ant-card-body) { padding-top: 0; }
.oa-profile__card :deep(.ant-tabs-nav) { margin-bottom: 20px; }

.oa-profile__state { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; }
.oa-profile__state-action { align-self: flex-start; }

.oa-profile__section {
  margin: 0 0 14px;
  font-size: 14px;
  font-weight: 600;
  color: var(--oa-text-strong);
}

.oa-profile__grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 40px;
  row-gap: 16px;
}

.oa-profile__field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.oa-profile__label { font-size: 13px; color: var(--oa-text-tertiary); }
.oa-profile__value { font-size: 14px; color: var(--oa-text-strong); }
.oa-profile__missing { color: var(--oa-text-tertiary); }

.oa-profile__code {
  display: inline-block;
  margin-left: 8px;
  padding: 1px 6px;
  font-size: 12px;
  color: var(--oa-text-secondary);
  background: var(--oa-bg-muted);
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius-xs);
}

.oa-profile__divider { height: 1px; margin: 20px 0; background: var(--oa-border-light); }

.oa-profile__note {
  margin: 20px 0 0;
  padding: 9px 12px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--oa-text-secondary);
  background: var(--oa-bg-muted);
  border: 1px solid var(--oa-border-light);
  border-radius: var(--oa-radius-xs);
}

/* 账号与安全 */
.oa-profile__row { display: flex; align-items: center; gap: 14px; padding: 14px 0; }
.oa-profile__row + .oa-profile__row { border-top: 1px solid var(--oa-border-light); }

.oa-profile__row-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 34px;
  height: 34px;
  font-size: 16px;
  color: var(--oa-primary);
  background: var(--oa-bg-muted);
  border-radius: var(--oa-radius-xs);
}

.oa-profile__row-main { flex: 1; min-width: 0; }
.oa-profile__row-title { font-size: 14px; color: var(--oa-text-strong); }
.oa-profile__row-desc { margin-top: 2px; font-size: 12px; color: var(--oa-text-tertiary); }
.oa-profile__row-state { flex: none; font-size: 13px; color: var(--oa-text-secondary); }

.oa-profile__modal-alert,
.oa-profile__modal-warning { margin-bottom: var(--oa-space-md); }

.oa-profile__rules {
  margin: var(--oa-space-sm) 0 0;
  padding-left: 18px;
  font-size: 12px;
  line-height: 1.9;
  color: var(--oa-text-secondary);
}

@media (max-width: 1180px) {
  .oa-profile__grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
