<script setup lang="ts">
/**
 * 个人中心。
 *
 * 数据来源：**只来自当前登录会话**（`useAuthStore().currentUser`）。
 * 后端「个人信息 / 账号安全」接口尚未提供，因此：
 * - 手机号、邮箱等会话里没有的字段一律显示「未提供」，**不编造**；
 * - 基本资料编辑抽屉可以打开、可以填写，但保存按钮**明确禁用**并说明原因；
 * - 账号与安全入口只做诚实提示，不跳转不存在的页面。
 *
 * 四态说明：本页数据来自内存中的登录会话，不存在网络加载与失败路径；
 * 会话未就绪时 `currentUser` 为 null，此时整页渲染空状态。
 */
import { computed, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import {
  ApartmentOutlined,
  EditOutlined,
  IdcardOutlined,
  LockOutlined,
  MailOutlined,
  PhoneOutlined,
  SafetyCertificateOutlined,
  UserOutlined,
} from '@ant-design/icons-vue'
import { useAuthStore } from '../../stores/auth'
import OaPageHero from '../../components/OaPageHero.vue'

const auth = useAuthStore()
const currentUser = computed(() => auth.currentUser)

type SectionKey = 'basic' | 'security'
const activeSection = ref<SectionKey>('basic')

const roleLabels: Record<string, string> = {
  EMPLOYEE: '普通员工',
  APPROVER: '审批人',
  SYSTEM_ADMIN: '系统管理员',
}

const roleText = computed(() =>
  (currentUser.value?.roles ?? []).map((role) => roleLabels[role] ?? role).join(' · '),
)

function onSectionClick({ key }: { key: string | number }) {
  if (key === 'basic' || key === 'security') activeSection.value = key
}

/* ------------------------------ 基本资料编辑 ------------------------------ */
const editOpen = ref(false)

/** 表单初值来自会话；仅用于展示编辑形态，保存能力尚未接入后端 */
const editForm = reactive({
  name: '',
  employeeNo: '',
  departmentName: '',
  positionName: '',
  phone: '',
  email: '',
})

function openEdit() {
  const user = currentUser.value
  editForm.name = user?.name ?? ''
  editForm.employeeNo = user?.employeeNo ?? ''
  editForm.departmentName = user?.departmentName ?? ''
  editForm.positionName = user?.positionName ?? ''
  editForm.phone = ''
  editForm.email = ''
  editFormError.value = ''
  editOpen.value = true
}

const editFormError = ref('')

function onSaveIntent() {
  editFormError.value = '资料保存接口尚未提供，本次修改不会提交到服务端。'
}
</script>

<template>
  <div class="oa-profile">
    <OaPageHero title="个人中心" subtitle="查看你的账号资料与安全设置" />

    <a-empty v-if="!currentUser" class="oa-profile__empty" description="登录会话尚未就绪，请重新登录后再试" />

    <div v-else class="oa-profile__body">
      <!-- 左栏：身份卡 + 分区菜单 -->
      <aside class="oa-profile__aside">
        <div class="oa-profile__identity">
          <span class="oa-profile__avatar">{{ currentUser.name.slice(0, 1) }}</span>
          <strong class="oa-profile__name">{{ currentUser.name }}</strong>
          <span class="oa-profile__meta">{{ currentUser.departmentName }} · {{ currentUser.positionName }}</span>
          <a-tag v-if="roleText" color="blue" class="oa-profile__role">{{ roleText }}</a-tag>
        </div>

        <a-menu
          class="oa-profile__menu"
          mode="inline"
          :selected-keys="[activeSection]"
          @click="onSectionClick"
        >
          <a-menu-item key="basic"><UserOutlined /> 基本信息</a-menu-item>
          <a-menu-item key="security"><LockOutlined /> 账号与安全</a-menu-item>
        </a-menu>
      </aside>

      <!-- 右栏：分区内容 -->
      <section class="oa-profile__main">
        <a-alert
          class="oa-profile__notice"
          type="warning"
          show-icon
          message="个人信息接口尚未提供，下方资料来自当前登录会话；手机号与邮箱会话中没有，显示为「未提供」。"
        />

        <a-card v-if="activeSection === 'basic'" :bordered="false" class="oa-profile__card">
          <template #title>基本信息</template>
          <template #extra>
            <a-button type="primary" ghost size="small" @click="openEdit">
              <EditOutlined /> 编辑
            </a-button>
          </template>

          <a-descriptions :column="2" bordered size="middle">
            <a-descriptions-item label="姓名">{{ currentUser.name }}</a-descriptions-item>
            <a-descriptions-item label="员工编号">{{ currentUser.employeeNo }}</a-descriptions-item>
            <a-descriptions-item label="部门">{{ currentUser.departmentName }}</a-descriptions-item>
            <a-descriptions-item label="岗位">{{ currentUser.positionName }}</a-descriptions-item>
            <a-descriptions-item label="手机号">
              <span class="oa-profile__missing">未提供</span>
            </a-descriptions-item>
            <a-descriptions-item label="邮箱">
              <span class="oa-profile__missing">未提供</span>
            </a-descriptions-item>
            <a-descriptions-item label="角色" :span="2">{{ roleText || '未分配' }}</a-descriptions-item>
          </a-descriptions>
        </a-card>

        <a-card v-else :bordered="false" class="oa-profile__card">
          <template #title>账号与安全</template>

          <a-list :data-source="[
            { icon: LockOutlined, title: '登录密码', desc: '定期更换密码可以降低账号风险' },
            { icon: PhoneOutlined, title: '绑定手机', desc: '用于接收审批通知与找回密码' },
            { icon: MailOutlined, title: '绑定邮箱', desc: '用于接收系统通知' },
          ]" :split="false">
            <template #renderItem="{ item }">
              <a-list-item>
                <a-list-item-meta>
                  <template #avatar><component :is="item.icon" class="oa-profile__sec-icon" /></template>
                  <template #title>{{ item.title }}</template>
                  <template #description>{{ item.desc }}</template>
                </a-list-item-meta>
                <a-button size="small" disabled>前往设置</a-button>
              </a-list-item>
            </template>
          </a-list>

          <p class="oa-profile__hint">
            账号安全设置需要后端「个人信息 / 账号安全」接口支持，当前版本尚未提供，因此入口暂不可用。
          </p>
        </a-card>
      </section>
    </div>

    <!-- 编辑抽屉：可填写，但保存未接入后端，明确禁用并给出原因 -->
    <a-drawer v-model:open="editOpen" title="编辑基本资料" :width="420" placement="right">
      <a-alert
        v-if="editFormError"
        class="oa-profile__drawer-alert"
        type="warning"
        show-icon
        :message="editFormError"
      />
      <a-form layout="vertical" :model="editForm">
        <a-form-item label="姓名" name="name">
          <a-input v-model:value="editForm.name" disabled />
        </a-form-item>
        <a-form-item label="员工编号" name="employeeNo">
          <a-input v-model:value="editForm.employeeNo" disabled />
        </a-form-item>
        <a-form-item label="部门" name="departmentName">
          <a-input v-model:value="editForm.departmentName" disabled />
        </a-form-item>
        <a-form-item label="岗位" name="positionName">
          <a-input v-model:value="editForm.positionName" disabled />
        </a-form-item>
        <a-form-item label="手机号" name="phone">
          <a-input v-model:value="editForm.phone" placeholder="接口接入后可编辑" />
        </a-form-item>
        <a-form-item label="邮箱" name="email">
          <a-input v-model:value="editForm.email" placeholder="接口接入后可编辑" />
        </a-form-item>
      </a-form>

      <template #footer>
        <div class="oa-profile__drawer-footer">
          <a-button @click="editOpen = false">取消</a-button>
          <a-tooltip title="资料保存接口尚未提供">
            <a-button type="primary" disabled @click="onSaveIntent">保存</a-button>
          </a-tooltip>
        </div>
      </template>
    </a-drawer>
  </div>
</template>

<style scoped>
.oa-profile { display: flex; flex-direction: column; gap: var(--oa-content-gap); }
.oa-profile__empty { padding: 48px 0; background: var(--oa-bg-container); border-radius: var(--oa-radius-lg); }

.oa-profile__body {
  display: grid;
  grid-template-columns: 260px minmax(0, 1fr);
  gap: var(--oa-content-gap);
  align-items: start;
}

.oa-profile__aside {
  overflow: hidden;
  background: var(--oa-bg-container);
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
  box-shadow: var(--oa-card-shadow);
}

.oa-profile__identity {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 24px 20px 18px;
  text-align: center;
}

.oa-profile__avatar {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin-bottom: 4px;
  font-size: 24px;
  font-weight: 600;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 50%;
}

.oa-profile__name { font-size: 16px; color: var(--oa-text-strong); }
.oa-profile__meta { font-size: 13px; color: var(--oa-text-secondary); }
.oa-profile__role { margin-top: 4px; }
.oa-profile__menu { border-inline-end: 0; }

.oa-profile__main { display: flex; flex-direction: column; gap: var(--oa-content-gap); }
.oa-profile__notice { border-radius: var(--oa-radius); font-size: 13px; }

.oa-profile__card {
  border: 1px solid var(--oa-card-border);
  border-radius: var(--oa-radius-lg);
  box-shadow: var(--oa-card-shadow);
}
.oa-profile__card :deep(.ant-card-head) { border-bottom-color: var(--oa-border-light); }

.oa-profile__missing { color: var(--oa-text-tertiary); }
.oa-profile__sec-icon { font-size: 16px; color: var(--oa-primary); }
.oa-profile__hint { margin: 16px 0 0; font-size: 12px; line-height: 1.7; color: var(--oa-text-tertiary); }

.oa-profile__drawer-alert { margin-bottom: 16px; }
.oa-profile__drawer-footer { display: flex; justify-content: flex-end; gap: 8px; }

@media (max-width: 1180px) {
  .oa-profile__body { grid-template-columns: minmax(0, 1fr); }
}

/* 统一卡片图标与文字间距 */
.oa-profile__body :deep(.ant-list-item-meta) { align-items: center; }
</style>
