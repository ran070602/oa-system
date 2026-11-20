<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import {
  BellOutlined,
  DownOutlined,
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  QuestionCircleOutlined,
  SearchOutlined,
  UserOutlined,
} from '@ant-design/icons-vue'
import { useAuthStore } from '../stores/auth'
import { useImStore } from '../stores/im'
import { useNotificationsStore } from '../stores/notifications'
import { visibleNavigation, type NavigationItem } from '../router/navigation'
import { oaLayout, oaShell, oaSiderMenuTheme } from '../theme'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()
const im = useImStore()
const notifications = useNotificationsStore()

/**
 * 即时通讯的 WebSocket 与未读状态**常驻在布局层**（用户已确认）：登录后就连，
 * 切到别的页面也不断，否则侧栏未读角标不会实时更新；离开布局或登出即停止并清空，
 * 避免下一个账号看到上一个账号的数据。
 *
 * 通知中心**没有实时推送**（契约明确），所以这里不用 WebSocket：
 * 进布局、切页面、从别的标签页切回来时各刷一次未读数（都是廉价的一次 GET），
 * 不做定时轮询。
 */
onMounted(() => {
  im.startSocket()
  void notifications.refreshUnread()
  document.addEventListener('visibilitychange', onVisibilityChange)
})
onBeforeUnmount(() => {
  im.stopSocket()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})
watch(
  () => route.path,
  () => {
    if (auth.isAuthenticated) void notifications.refreshUnread()
  },
)
watch(
  () => auth.isAuthenticated,
  (authenticated) => {
    if (authenticated) {
      im.startSocket()
      void notifications.refreshUnread()
    } else {
      im.reset()
      notifications.reset()
    }
  },
)

function onVisibilityChange() {
  if (document.visibilityState === 'visible' && auth.isAuthenticated) void notifications.refreshUnread()
}

/** 侧栏条目角标：数量由对应 store 提供，导航表只声明「要哪种角标」 */
function badgeCountOf(item: NavigationItem): number {
  if (item.badge === 'im-unread') return im.unreadTotal
  if (item.badge === 'notification-unread') return notifications.unreadCount
  return 0
}

function goNotifications() {
  void router.push('/notifications')
}

/** 按角色过滤后的分组导航（分组标题 + 条目） */
const menuGroups = computed(() => visibleNavigation(auth.currentUser?.roles ?? []))
/** 扁平化后的条目列表：选中态与展开态都要在整棵导航里查找 */
const flatItems = computed(() => menuGroups.value.flatMap((group) => group.items))
const collapsed = ref(false)

/**
 * 侧边导航当前选中项。
 * 取「匹配到的最长路径」，这样 /organization/employees 这类子路由也能高亮父项。
 */
const selectedKeys = computed(() => {
  const paths: string[] = []
  for (const item of flatItems.value) {
    paths.push(item.path)
    for (const child of item.children ?? []) paths.push(child.path)
  }
  return paths
    .filter((path) => path && (route.path === path || route.path.startsWith(`${path}/`)))
    .sort((a, b) => b.length - a.length)
    .slice(0, 1)
})

/**
 * 侧边导航展开的分组：只展开「当前路由所在的分组」。
 * 刻意不默认展开全部分组 —— 管理菜单默认撑开会让普通员工的第一屏多出一堆无关项，
 * 也会让「点一下分组标题还能收起」这个交互失效。
 */
const openKeys = ref<string[]>([])
watch(
  [() => route.path, flatItems],
  ([path]) => {
    const parent = flatItems.value.find((item) =>
      item.children?.some((child) => path === child.path || path.startsWith(`${child.path}/`)),
    )
    openKeys.value = parent ? [parent.path] : []
  },
  { immediate: true },
)

const pageTitle = computed(() => String(route.meta.title ?? '协同办公'))

function onMenuClick({ key }: { key: string | number }) {
  if (typeof key !== 'string') return
  // 未开发入口的 key 以 `soon:` 开头：点击不跳转（条目上已有「待开放」小标说明）
  if (key.startsWith('soon:')) return
  if (key !== route.path) router.push(key)
}

function onUserMenuClick({ key }: { key: string | number }) {
  if (key === 'profile') router.push('/profile')
  if (key === 'logout') void logout()
}

/** 全局搜索：后端搜索接口尚未提供，这里只做诚实的占位反馈，不做假搜索 */
function onSearchIntent() {
  message.info('全局搜索尚未开发：后端搜索接口未提供')
}

async function logout() {
  try {
    const outcome = await auth.logout()
    await router.replace('/login')
    // 只有服务端明确确认撤销（200，或本轮本就没有会话）时才可以说「已退出」。
    // 401 只证明本机凭证不可用，不能证明服务端会话已被撤销。
    if (outcome === 'session-invalid') {
      message.warning('登录凭证已失效，本机登录状态已清除；服务端会话是否已撤销无法确认')
    } else {
      message.success('已退出登录')
    }
  } catch {
    message.error('退出未完成，服务端撤销结果未知。请检查网络后重试')
  }
}
</script>

<template>
  <a-layout class="oa-shell">
    <a-layout-sider
      class="oa-sider"
      :width="oaLayout.siderWidthFluid"
      :collapsed-width="64"
      :collapsed="collapsed"
      :trigger="null"
      collapsible
      :style="{ background: oaShell.siderBg }"
    >
      <div class="oa-sider__brand">
        <span class="oa-sider__mark">OA</span>
        <strong v-show="!collapsed" class="oa-sider__name">办公系统</strong>
      </div>

      <!-- 深色菜单主题只作用于侧边栏这一块表面；全局菜单保持浅色，否则白底上的菜单会看不清 -->
      <a-config-provider :theme="oaSiderMenuTheme">
        <a-menu
          v-model:open-keys="openKeys"
          class="oa-sider__menu"
          mode="inline"
          :selected-keys="selectedKeys"
          @click="onMenuClick"
        >
          <!-- 分组标题 + 条目：比原来一条平铺列表更好扫读 -->
          <a-menu-item-group v-for="group in menuGroups" :key="group.key">
            <template #title>
              <span v-show="!collapsed" class="oa-sider__group-title">{{ group.title }}</span>
            </template>

            <template v-for="item in group.items" :key="item.path || item.label">
              <a-sub-menu v-if="item.children?.length" :key="item.path">
                <template #icon><component :is="item.icon" /></template>
                <template #title>{{ item.label }}</template>
                <a-menu-item v-for="child in item.children" :key="child.path">{{ child.label }}</a-menu-item>
              </a-sub-menu>

              <a-menu-item
                v-else
                :key="item.soon ? `soon:${item.label}` : item.path"
                :class="{ 'oa-sider__item--soon': item.soon }"
              >
                <template #icon><component :is="item.icon" /></template>
                <span class="oa-sider__item-label">{{ item.label }}</span>
                <!--
                  未读角标只放侧栏（用户决定）：顶栏那个铃铛留给后续的通知中心。
                  数量来自 IM store（GET /unread），由常驻 WebSocket 的 CHANGED 提示驱动刷新。
                -->
                <a-badge
                  v-if="!collapsed && badgeCountOf(item) > 0"
                  class="oa-sider__item-badge"
                  :count="badgeCountOf(item)"
                  :overflow-count="99"
                />
                <!-- 用 v-if 而不是 v-show：未开发入口只有 3 个，没必要给每个条目都留一个隐藏节点 -->
                <span v-if="item.soon && !collapsed" class="oa-sider__soon">待开放</span>
              </a-menu-item>
            </template>
          </a-menu-item-group>
        </a-menu>
      </a-config-provider>
    </a-layout-sider>

    <a-layout>
      <a-layout-header class="oa-header">
        <div class="oa-header__left">
          <button
            class="oa-icon-button"
            type="button"
            :aria-label="collapsed ? '展开导航' : '收起导航'"
            @click="collapsed = !collapsed"
          >
            <MenuUnfoldOutlined v-if="collapsed" />
            <MenuFoldOutlined v-else />
          </button>
          <h1 class="oa-header__title">{{ pageTitle }}</h1>
        </div>

        <div class="oa-header__search" role="search">
          <SearchOutlined class="oa-header__search-icon" />
          <input
            class="oa-header__search-input"
            type="text"
            readonly
            placeholder="搜索申请、人员、流程..."
            aria-label="全局搜索"
            @click="onSearchIntent"
            @keydown.enter.prevent="onSearchIntent"
          >
          <span class="oa-header__search-kbd">Ctrl + K</span>
        </div>

        <div class="oa-header__right">
          <!--
            铃铛进通知中心（用户已确认顶栏铃铛留给通知中心）。角标数字来自
            GET /notifications/unread-count：契约本批没有实时推送，所以由布局层在
            进布局 / 切页面 / 回到标签页时各刷一次，不做定时轮询。
          -->
          <a-tooltip title="通知中心">
            <a-badge :count="notifications.unreadCount" :overflow-count="99">
              <button class="oa-icon-button" type="button" aria-label="通知中心" @click="goNotifications">
                <BellOutlined />
              </button>
            </a-badge>
          </a-tooltip>

          <a-tooltip title="帮助中心尚未开发">
            <button class="oa-icon-button" type="button" aria-label="帮助中心"><QuestionCircleOutlined /></button>
          </a-tooltip>

          <a-dropdown placement="bottomRight" :trigger="['click']">
            <button class="user-trigger" type="button">
              <span class="user-trigger__avatar">{{ auth.currentUser?.name.slice(0, 1) }}</span>
              <span class="user-trigger__name">{{ auth.currentUser?.name }}</span>
              <DownOutlined class="user-trigger__caret" />
            </button>
            <template #overlay>
              <a-menu @click="onUserMenuClick">
                <a-menu-item key="profile"><UserOutlined /> 个人中心</a-menu-item>
                <a-menu-item key="logout" danger :disabled="auth.loggingOut">
                  <LogoutOutlined /> {{ auth.loggingOut ? '正在退出…' : '退出登录' }}
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </div>
      </a-layout-header>

      <a-layout-content class="oa-content">
        <RouterView />
      </a-layout-content>
    </a-layout>
  </a-layout>
</template>

<style scoped>
/* 外壳固定视口高度、由内容区自己滚：
   以前是 `min-height: 100vh`，内容一长整个外壳就被撑高 —— 页面出现滚动条，
   审批中心那种「左列表 + 右详情」的两栏会跟着整页一起滚（用户反馈的手感问题），
   而且两栏各自的滚动条永远不生效。改成定高后，面板类页面铺满视口、两栏各自滚；
   文档型页面（申请表单、个人中心等）则在 .oa-content 内部滚动，行为不变。 */
.oa-shell {
  height: 100vh;
  overflow: hidden;
}

.oa-sider__brand {
  display: flex;
  align-items: center;
  gap: 10px;
  height: var(--oa-header-height);
  padding: 0 18px;
  overflow: hidden;
}

.oa-sider__mark {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  font-size: 11px;
  font-weight: 700;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 8px;
}

.oa-sider__name {
  font-size: 15px;
  font-weight: 600;
  color: var(--oa-sider-logo-text);
  white-space: nowrap;
}

.oa-sider__menu { border-inline-end: 0; }

/* 分组标题：比条目标题更暗一档，形成层级；条目用内边距撑开节奏，不额外加分割线 */
.oa-sider__group-title {
  display: block;
  padding: 0 4px;
  font-size: var(--oa-font-micro);
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--oa-sider-group-title);
}

/* 让分组标题与上一组之间拉开距离，同时压缩组内第一项的顶部留白 */
.oa-sider__menu :deep(.ant-menu-item-group) + :deep(.ant-menu-item-group) {
  margin-top: var(--oa-space-sm);
}
.oa-sider__menu :deep(.ant-menu-item-group-title) {
  padding: 0 14px var(--oa-space-xs);
  line-height: 22px;
}

/* 子菜单（任务协同 / 组织架构）的标题配色：
   antd 只要子项被选中，就会给父级子菜单加 `.ant-menu-submenu-selected`，
   并对标题套用「选中」文字色 —— 那是给**白底**选中条目准备的深色（#172033）。
   深色侧栏上标题底色是透明，于是变成深底深字，看起来像「任务协同」字样消失了。
   这里把选中态的标题改回侧栏正常的浅色文字（hover 档，保留一点强调），
   真正的选中高亮仍然落在子项与白色底条上。 */
.oa-sider__menu :deep(.ant-menu-submenu-selected > .ant-menu-submenu-title),
.oa-sider__menu :deep(.ant-menu-submenu-selected > .ant-menu-submenu-title:hover) {
  color: var(--oa-sider-item-text-hover);
}

/* 条目：标题占满可用宽度，右侧留给「待开放」小标 */
.oa-sider__item-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }

/* 即时通讯未读角标：贴着条目右端，不参与文字省略 */
.oa-sider__item-badge { flex: none; margin-left: var(--oa-space-xs); line-height: 1; }

/* 未开发入口：整条压暗，避免看起来和可用入口一样；小标用弱边框弱文字，不用告警色 */
.oa-sider__item--soon { color: var(--oa-sider-group-title); }
.oa-sider__soon {
  flex: none;
  margin-left: var(--oa-space-xs);
  padding: 0 6px;
  font-size: var(--oa-font-micro);
  line-height: 17px;
  color: var(--oa-sider-group-title);
  border: 1px solid var(--oa-sider-item-bg-hover);
  border-radius: var(--oa-radius-xs);
}

.oa-header {
  display: flex;
  align-items: center;
  gap: var(--oa-space);
  height: var(--oa-header-height);
  padding: 0 20px;
  line-height: normal;
  border-bottom: 1px solid var(--oa-header-border);
}

.oa-header__left { display: flex; flex: none; align-items: center; gap: 10px; }
.oa-header__title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.4; color: var(--oa-text-strong); }

.oa-header__search {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  max-width: 420px;
  height: 34px;
  margin: 0 auto;
  padding: 0 12px;
  background: var(--oa-search-bg);
  border-radius: var(--oa-radius);
}

.oa-header__search-icon { color: var(--oa-text-tertiary); }
.oa-header__search-input {
  flex: 1;
  min-width: 0;
  font: inherit;
  font-size: 13px;
  color: var(--oa-text);
  background: transparent;
  border: 0;
  outline: none;
  cursor: pointer;
}
.oa-header__search-kbd {
  flex: none;
  font-size: 11px;
  color: var(--oa-text-tertiary);
  white-space: nowrap;
}

.oa-header__right { display: flex; flex: none; align-items: center; gap: 6px; }

.oa-icon-button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  font-size: 16px;
  color: var(--oa-text-secondary);
  background: transparent;
  border: 0;
  border-radius: var(--oa-radius);
  cursor: pointer;
}
.oa-icon-button:hover { color: var(--oa-primary); background: var(--oa-bg-muted); }

.user-trigger {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px 4px 4px;
  color: var(--oa-text);
  background: transparent;
  border: 0;
  border-radius: var(--oa-radius);
  cursor: pointer;
}
.user-trigger:hover { background: var(--oa-bg-muted); }

.user-trigger__avatar {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  font-size: 12px;
  color: var(--oa-text-on-primary);
  background: var(--oa-primary);
  border-radius: 50%;
}
.user-trigger__name { font-size: 13px; }
.user-trigger__caret { font-size: 10px; color: var(--oa-text-tertiary); }

.oa-content {
  /* 内容区是 flex 列：页面根节点用 `flex: 1; min-height: 0` 就能撑满视口高度
     （即时通讯、组织通讯录、审批中心这类「面板/多栏」页面需要整个屏幕的高度，
     内部各自滚动）；`overflow-y: auto` 让文档型页面（申请表单、个人中心等）
     在本区域内滚动，而不是把整个外壳撑高。 */
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 28px;
  background: var(--oa-bg-layout);
}
</style>
