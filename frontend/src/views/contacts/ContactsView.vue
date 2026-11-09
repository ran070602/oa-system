<script setup lang="ts">
/**
 * 组织通讯录（`/contacts`）——页头 + 三栏（组织架构 / 员工列表 / 员工信息与沟通）。
 *
 * 数据通路（本批次唯一接真实接口的页面，必须走已有 API 层，不自造 mock）：
 *   - `getDepartmentTree()`                                → 部门树
 *   - `getEmployees({ page, size, name, departmentCode })` → 员工分页
 * Mock 模式下由接口层返回演示数据；真实模式走 `/api/v1/*`。
 * 因此本页四条状态（加载中 / 异常 / 空数据 / 权限不足）都有真实代码路径。
 *
 * 两条业务红线：
 *   1. 联系方式不编造：`Employee` 只有员工编号、部门、岗位、在职状态，**没有电话与邮箱**，
 *      右栏一律显示「未提供」并说明原因，不做任何演示数据填充。
 *   2. 消息功能属于「待开发」：输入框与「发送」按钮保持 `disabled`，并用 `a-alert`
 *      明确标注「消息功能开发中」，不渲染成可发送的样子。
 *
 * 权限：`/contacts` 路由只要求登录（`meta.requiresAuth`），所以所有登录用户都能访问本页；
 * 若后端将来按部门 / 角色收紧可见范围并返回 403，走「权限不足」分支，不渲染任何数据。
 */
import { computed, onBeforeUnmount, ref, watch, type CSSProperties } from 'vue'
import { ApiError } from '../../api/http'
import { getDepartmentTree, getEmployees } from '../../api/organization'
import OaPageHero from '../../components/OaPageHero.vue'
import OaPanelCard from '../../components/OaPanelCard.vue'
import { oaFont, oaPaginationDefaults } from '../../theme'
import type { DepartmentNode, Employee } from '../../types/organization'
import { runtime } from '../../utils/runtime'

/** 虚拟根节点 key：代表「全部」，与真实部门的 `dept-<id>` 区分开 */
const ALL_DEPARTMENTS_KEY = 'dept-all'
/** 员工列表每页条数：与分页令牌保持一致，避免页面自己发明一套分页尺寸 */
const EMPLOYEE_PAGE_SIZE = oaPaginationDefaults.defaultPageSize
/** 姓名搜索防抖时长（毫秒）：边输入边查，但不至于每敲一个字打一次接口 */
const SEARCH_DEBOUNCE_MS = 300

/**
 * 左栏树节点。这里显式定义结构、而不是把接口的 `DepartmentNode` 直接丢给 `a-tree`：
 * 节点标题要拼成「部门名 (人数)」，并且需要一个「全部」虚拟根节点。
 * 结构对 `a-tree` 的 `DataNode`（`key` / `title` / `children`）是兼容的。
 */
interface DepartmentTreeNode {
  key: string
  /** 展示标题：`部门名 (人数)`；人数未知时只显示部门名 */
  title: string
  /** 纯部门名，用于中栏「当前部门」文案 */
  name: string
  /** 接口的部门编码；`null` 表示「全部」（不按部门过滤） */
  code: string | null
  children?: DepartmentTreeNode[]
}

/**
 * 字号 / 行高在 `css-variables.ts` 里没有镜像（那里只有颜色、圆角、间距），
 * 因此把 `oaFont` 桥接成页面级 CSS 变量给 scoped CSS 用，避免在样式里硬编码字号。
 */
const pageStyle: CSSProperties = {
  '--contacts-font-small': `${oaFont.sizeSmall}px`,
  '--contacts-font-caption': `${oaFont.sizeCaption}px`,
  '--contacts-font-title': `${oaFont.sizeTitle}px`,
  '--contacts-line-height': `${oaFont.lineHeight}`,
}

// ---- 左栏：组织架构 ----
const treeLoading = ref(false)
const treeError = ref<string | null>(null)
const treeData = ref<DepartmentTreeNode[]>([])
const selectedTreeKeys = ref<(string | number)[]>([ALL_DEPARTMENTS_KEY])

// ---- 中栏：员工列表 ----
const listLoading = ref(false)
const listError = ref<string | null>(null)
const employees = ref<Employee[]>([])
const listTotal = ref(0)
const listPage = ref(1)
const keyword = ref('')

// ---- 当前筛选条件 / 选中员工 ----
const activeDepartmentCode = ref<string | null>(null)
const activeDepartmentName = ref('全部')
const selectedEmployeeId = ref<number | null>(null)

/** 接口返回 403：整页只显示权限说明，不渲染部门与员工数据 */
const permissionDenied = ref(false)

const selectedEmployee = computed<Employee | null>(
  () => employees.value.find((item) => item.id === selectedEmployeeId.value) ?? null,
)

/** 左栏标题右侧的部门数（不含「全部」虚拟根节点） */
const departmentCount = computed(() => {
  const roots = treeData.value[0]?.children
  return roots ? countDepartmentNodes(roots) : 0
})

/** 组件卸载标记 + 请求序号：共同保证「卸载后不写 state」且乱序响应被丢弃 */
let disposed = false
let treeRequestSeq = 0
let listRequestSeq = 0
let searchTimer: ReturnType<typeof setTimeout> | null = null

/** tree key → 节点，供 `a-tree` 的 select 事件反查部门 */
const treeNodeIndex = new Map<string, DepartmentTreeNode>()

function countDepartmentNodes(nodes: DepartmentTreeNode[]): number {
  return nodes.reduce(
    (total, node) => total + 1 + (node.children ? countDepartmentNodes(node.children) : 0),
    0,
  )
}

/**
 * 整棵子树的人数合计。
 *
 * 接口的 `employeeCount` 是「本部门人数」（演示数据：总部 2 + 技术部 5 + 人力资源部 3 +
 * 财务部 3 + 筹备部 2 = 15，与员工列表返回的 total 一致），所以「全部」虚拟根节点的人数
 * 必须逐层累加，不能直接取某一个节点的 `employeeCount`。
 * 只要有任一节点没有给出数字，就返回 `null` —— 宁可不显示人数，也不给出错误的合计数。
 */
function sumEmployeeCount(node: DepartmentNode): number | null {
  if (typeof node.employeeCount !== 'number' || !Number.isFinite(node.employeeCount)) return null
  let total = node.employeeCount
  for (const child of node.children ?? []) {
    const childCount = sumEmployeeCount(child)
    if (childCount === null) return null
    total += childCount
  }
  return total
}

function toTreeNode(node: DepartmentNode): DepartmentTreeNode {
  const result: DepartmentTreeNode = {
    key: `dept-${node.id}`,
    name: node.name,
    title: typeof node.employeeCount === 'number' ? `${node.name} (${node.employeeCount})` : node.name,
    code: node.code,
  }
  const children = node.children?.map(toTreeNode)
  if (children?.length) result.children = children
  return result
}

function indexTreeNodes(nodes: DepartmentTreeNode[]) {
  for (const node of nodes) {
    treeNodeIndex.set(node.key, node)
    if (node.children) indexTreeNodes(node.children)
  }
}

/** 部门树 → `a-tree` 的 treeData：真实部门统一挂在「全部」虚拟根节点下 */
function buildTreeData(nodes: DepartmentNode[]): DepartmentTreeNode[] {
  treeNodeIndex.clear()
  // 接口没有返回任何部门：交给左栏的空状态呈现，不凭空造节点
  if (!nodes.length) return []

  const children = nodes.map(toTreeNode)
  indexTreeNodes(children)

  let total: number | null = 0
  for (const node of nodes) {
    const count = sumEmployeeCount(node)
    if (count === null) {
      total = null
      break
    }
    total += count
  }

  const root: DepartmentTreeNode = {
    key: ALL_DEPARTMENTS_KEY,
    name: '全部',
    title: total === null ? '全部' : `全部 (${total})`,
    code: null,
    children,
  }
  treeNodeIndex.set(root.key, root)
  return [root]
}

function resetToAllDepartments() {
  selectedTreeKeys.value = [ALL_DEPARTMENTS_KEY]
  activeDepartmentCode.value = null
  activeDepartmentName.value = '全部'
}

/** 把任意异常转成「哪一步失败 + 用户能做什么」的可读文案 */
function describeError(error: unknown, action: string): string {
  const detail = error instanceof Error && error.message ? error.message : ''
  return detail ? `${action}失败：${detail}` : `${action}失败，请稍后重试`
}

/** 后端按部门 / 角色收紧权限时会返回 403，这属于「权限不足」而不是「加载失败」 */
function isPermissionError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.code === 'FORBIDDEN')
}

async function loadDepartmentTree(): Promise<void> {
  const requestSeq = ++treeRequestSeq
  treeLoading.value = true
  treeError.value = null
  permissionDenied.value = false

  try {
    const nodes = await getDepartmentTree()
    if (disposed || requestSeq !== treeRequestSeq) return
    treeData.value = buildTreeData(Array.isArray(nodes) ? nodes : [])
    resetToAllDepartments()
  } catch (error) {
    if (disposed || requestSeq !== treeRequestSeq) return
    treeData.value = []
    treeNodeIndex.clear()
    if (isPermissionError(error)) {
      permissionDenied.value = true
    } else {
      treeError.value = describeError(error, '部门数据加载')
    }
  } finally {
    // 只有最后一次请求有权复位 loading，避免旧请求关掉新请求的加载态
    if (!disposed && requestSeq === treeRequestSeq) treeLoading.value = false
  }
}

async function loadEmployees(): Promise<void> {
  const requestSeq = ++listRequestSeq
  listLoading.value = true
  listError.value = null

  try {
    const result = await getEmployees({
      page: listPage.value,
      size: EMPLOYEE_PAGE_SIZE,
      name: keyword.value.trim() || undefined,
      departmentCode: activeDepartmentCode.value ?? undefined,
    })
    if (disposed || requestSeq !== listRequestSeq) return
    const records = Array.isArray(result.records) ? result.records : []
    employees.value = records
    listTotal.value = typeof result.total === 'number' ? result.total : records.length
    syncSelection()
  } catch (error) {
    if (disposed || requestSeq !== listRequestSeq) return
    employees.value = []
    listTotal.value = 0
    selectedEmployeeId.value = null
    listError.value = describeError(error, '员工列表加载')
  } finally {
    if (!disposed && requestSeq === listRequestSeq) listLoading.value = false
  }
}

/** 选中的员工不在新一页数据里时回退到第一条，避免右栏停留在「上一页的人」 */
function syncSelection() {
  if (employees.value.some((item) => item.id === selectedEmployeeId.value)) return
  const first = employees.value[0]
  selectedEmployeeId.value = first ? first.id : null
}

function selectEmployee(id: number) {
  selectedEmployeeId.value = id
}

function onDepartmentSelect(selectedKeys: (string | number)[]) {
  // `a-tree` 允许再次点击已选节点取消选中，此时 selectedKeys 为空；
  // 这里保持当前部门不变，避免出现「没有选中部门」的模糊态（要回到全部请点「全部」节点）。
  const key = selectedKeys.length ? selectedKeys[0] : undefined
  if (key === undefined) return
  const node = treeNodeIndex.get(String(key))
  if (!node) return

  selectedTreeKeys.value = [node.key]
  activeDepartmentCode.value = node.code
  activeDepartmentName.value = node.name
  listPage.value = 1
  void loadEmployees()
}

function clearSearchTimer() {
  if (searchTimer !== null) {
    clearTimeout(searchTimer)
    searchTimer = null
  }
}

/** 回车 / 点搜索图标：立即查询，不等防抖 */
function onSearchSubmit() {
  clearSearchTimer()
  listPage.value = 1
  void loadEmployees()
}

function onPageChange(nextPage: number) {
  listPage.value = nextPage
  void loadEmployees()
}

/** 部门树失败时的整页重试：先回到「全部」，保证树与列表的筛选条件一致 */
function retryAll() {
  resetToAllDepartments()
  listPage.value = 1
  void loadDepartmentTree()
  void loadEmployees()
}

watch(keyword, () => {
  clearSearchTimer()
  searchTimer = setTimeout(() => {
    searchTimer = null
    listPage.value = 1
    void loadEmployees()
  }, SEARCH_DEBOUNCE_MS)
})

onBeforeUnmount(() => {
  disposed = true
  clearSearchTimer()
})

void loadDepartmentTree()
void loadEmployees()

/** 头像圈显示姓氏：中文取首字，拉丁字母转大写 */
function avatarText(name: string): string {
  const trimmed = name.trim()
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : '?'
}

/** 后端返回未知状态时不崩溃、不误判为「在职」 */
function employmentLabel(status: string): string {
  if (status === 'ACTIVE') return '在职'
  if (status === 'INACTIVE') return '已离职'
  return '未知状态'
}

function employmentColor(status: string): 'success' | 'default' {
  return status === 'ACTIVE' ? 'success' : 'default'
}
</script>

<template>
  <div class="contacts-page" :style="pageStyle">
    <OaPageHero title="组织通讯录" subtitle="按部门查看组织成员与联系方式" />

    <!-- Mock 模式：数据由接口层返回演示数据，明确标注，避免被当成真实组织数据 -->
    <a-alert
      v-if="runtime.apiMode === 'mock'"
      type="info"
      show-icon
      message="当前为 Mock 演示模式，通讯录展示的是接口层返回的演示数据。"
    />

    <!-- 权限不足：接口返回 403（所有登录用户默认可访问本页，此分支对应后端将来按部门收紧可见范围） -->
    <a-result
      v-if="permissionDenied"
      status="403"
      title="暂无组织通讯录访问权限"
      sub-title="当前账号没有查看组织成员信息的权限，请联系管理员开通后重新加载。"
    >
      <template #extra>
        <a-button type="primary" @click="retryAll">重新加载</a-button>
      </template>
    </a-result>

    <!-- 异常：部门树取不到时整页不可用，给出具体错误与重试入口 -->
    <a-result v-else-if="treeError" status="error" title="通讯录加载失败" :sub-title="treeError">
      <template #extra>
        <a-button type="primary" @click="retryAll">重试</a-button>
      </template>
    </a-result>

    <div v-else class="contacts-grid">
      <!-- 左栏｜组织架构 -->
      <OaPanelCard title="组织架构">
        <template #icon><ApartmentOutlined /></template>
        <template #extra>
          <span v-if="departmentCount">共 {{ departmentCount }} 个部门</span>
        </template>
        <div class="contacts-column__body">
          <a-skeleton v-if="treeLoading" active :paragraph="{ rows: 6 }" />
          <a-empty v-else-if="!treeData.length" description="暂无部门数据" />
          <!-- 说明：`default-expand-all` 只在 a-tree 挂载那一刻展开一次，异步返回的
               treeData 不会补展开；所以这里等数据到位后再挂载（v-else），保证默认全展开。 -->
          <a-tree
            v-else
            :tree-data="treeData"
            :selected-keys="selectedTreeKeys"
            default-expand-all
            block-node
            @select="onDepartmentSelect"
          />
        </div>
      </OaPanelCard>

      <!-- 中栏｜员工列表 -->
      <OaPanelCard title="员工列表">
        <template #icon><TeamOutlined /></template>
        <template #extra>{{ activeDepartmentName }} · 共 {{ listTotal }} 人</template>
        <a-input-search
          v-model:value="keyword"
          placeholder="输入姓名搜索"
          allow-clear
          @search="onSearchSubmit"
        />
        <div class="contacts-column__body contacts-list">
          <a-skeleton v-if="listLoading" active :paragraph="{ rows: 6 }" />
          <a-result
            v-else-if="listError"
            status="error"
            title="员工列表加载失败"
            :sub-title="listError"
          >
            <template #extra>
              <a-button @click="loadEmployees">重试</a-button>
            </template>
          </a-result>
          <!-- 加载中与空数据互斥：上面是 v-if / v-else-if 链 -->
          <a-empty v-else-if="!employees.length" description="没有找到匹配的员工" />
          <ul v-else class="employee-list">
            <li v-for="employee in employees" :key="employee.id">
              <button
                type="button"
                class="employee-item"
                :class="{ 'employee-item--active': employee.id === selectedEmployeeId }"
                :aria-current="employee.id === selectedEmployeeId ? 'true' : undefined"
                @click="selectEmployee(employee.id)"
              >
                <a-avatar :size="36" class="employee-item__avatar">
                  {{ avatarText(employee.name) }}
                </a-avatar>
                <span class="employee-item__meta">
                  <span class="employee-item__name">{{ employee.name }}</span>
                  <span class="employee-item__position">{{ employee.positionName }}</span>
                </span>
              </button>
            </li>
          </ul>
        </div>
        <a-pagination
          v-if="listTotal > EMPLOYEE_PAGE_SIZE"
          v-bind="oaPaginationDefaults"
          :show-size-changer="false"
          size="small"
          :current="listPage"
          :page-size="EMPLOYEE_PAGE_SIZE"
          :total="listTotal"
          class="contacts-list__pagination"
          @change="onPageChange"
        />
      </OaPanelCard>

      <!-- 右栏｜员工信息 + 沟通区域 -->
      <OaPanelCard title="员工信息">
        <template #icon><IdcardOutlined /></template>
        <div class="contacts-column__body">
          <template v-if="selectedEmployee">
            <div class="profile">
              <a-avatar :size="64" class="profile__avatar">
                {{ avatarText(selectedEmployee.name) }}
              </a-avatar>
              <div class="profile__text">
                <h2 class="profile__name">{{ selectedEmployee.name }}</h2>
                <p class="profile__meta">
                  {{ selectedEmployee.departmentName }} · {{ selectedEmployee.positionName }}
                </p>
              </div>
            </div>

            <a-descriptions :column="1" size="small" class="profile__section">
              <a-descriptions-item label="员工编号">
                {{ selectedEmployee.employeeNo }}
              </a-descriptions-item>
              <a-descriptions-item label="所属部门">
                {{ selectedEmployee.departmentName }}
              </a-descriptions-item>
              <a-descriptions-item label="岗位">
                {{ selectedEmployee.positionName }}
              </a-descriptions-item>
              <a-descriptions-item label="在职状态">
                <a-tag :color="employmentColor(selectedEmployee.employmentStatus)">
                  {{ employmentLabel(selectedEmployee.employmentStatus) }}
                </a-tag>
              </a-descriptions-item>
            </a-descriptions>

            <!-- 联系方式：`Employee` 类型没有电话 / 邮箱字段，只显示「未提供」，不编造数据 -->
            <a-divider orientation="left" class="profile__divider">
              <PhoneOutlined /> 联系方式
            </a-divider>
            <a-descriptions :column="1" size="small">
              <a-descriptions-item label="电话">
                <span class="contacts-muted">未提供</span>
              </a-descriptions-item>
              <a-descriptions-item label="邮箱">
                <span class="contacts-muted">未提供</span>
              </a-descriptions-item>
            </a-descriptions>
            <p class="contacts-hint">员工数据接口暂未返回电话与邮箱字段，接入后会在此展示。</p>

            <!-- 沟通区域：消息功能「待开发」，输入框与发送按钮必须保持 disabled -->
            <a-divider orientation="left" class="profile__divider">
              <MessageOutlined /> 发起沟通
            </a-divider>
            <a-alert
              type="warning"
              show-icon
              message="消息功能开发中"
              description="站内消息尚未接入后端，输入框与发送按钮暂不可用。"
            />
            <div class="profile__message">
              <a-textarea :rows="3" disabled placeholder="消息功能开发中，暂不支持发送" />
              <a-button class="profile__send" type="primary" disabled>发送</a-button>
            </div>
          </template>

          <a-empty v-else description="请从员工列表中选择一位同事查看信息" />
        </div>
      </OaPanelCard>
    </div>
  </div>
</template>

<style scoped>
.contacts-page {
  display: flex;
  flex-direction: column;
  gap: var(--oa-content-gap);
}

/* 三栏：组织架构 240px / 员工列表 300px / 员工信息自适应。
   这里只写布局（列宽、对齐），颜色、圆角、间距全部走 --oa-* 令牌。 */
.contacts-grid {
  display: grid;
  grid-template-columns: 240px 300px minmax(0, 1fr);
  gap: var(--oa-space);
  align-items: start;
}

/* 每栏内容各自滚动，避免中栏的长列表把右栏顶出视口 */
.contacts-column__body {
  max-height: 60vh;
  overflow: auto;
}

.contacts-list {
  margin-top: var(--oa-space-sm);
}

.employee-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.employee-item {
  display: flex;
  align-items: center;
  gap: var(--oa-space-sm);
  width: 100%;
  padding: var(--oa-space-sm);
  font: inherit;
  color: var(--oa-text);
  text-align: left;
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--oa-radius);
}

.employee-item:hover {
  background: var(--oa-bg-muted);
}

.employee-item:focus-visible {
  outline: 2px solid var(--oa-primary);
  outline-offset: 1px;
}

.employee-item--active {
  background: var(--oa-primary-soft);
}

.employee-item--active .employee-item__name {
  color: var(--oa-primary);
}

.employee-item__avatar {
  flex: none;
}

.employee-item__meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.employee-item__name {
  font-size: var(--contacts-font-small);
  color: var(--oa-text-strong);
}

.employee-item__position {
  overflow: hidden;
  font-size: var(--contacts-font-caption);
  color: var(--oa-text-tertiary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.profile {
  display: flex;
  align-items: center;
  gap: var(--oa-space);
}

.profile__avatar {
  flex: none;
}

.profile__name {
  margin: 0;
  font-size: var(--contacts-font-title);
  color: var(--oa-text-strong);
}

.profile__meta {
  margin: var(--oa-space-sm) 0 0;
  font-size: var(--contacts-font-small);
  line-height: var(--contacts-line-height);
  color: var(--oa-text-secondary);
}

.profile__section {
  margin-top: var(--oa-space);
}

.profile__divider {
  margin: var(--oa-space) 0 var(--oa-space-sm);
}

.contacts-muted {
  color: var(--oa-text-tertiary);
}

.contacts-hint {
  margin: var(--oa-space-sm) 0 0;
  font-size: var(--contacts-font-caption);
  line-height: var(--contacts-line-height);
  color: var(--oa-text-tertiary);
}

.profile__message {
  display: flex;
  flex-direction: column;
  gap: var(--oa-space-sm);
  margin-top: var(--oa-space-sm);
}

/* 发送按钮按内容宽度，不拉满整行 */
.profile__send {
  align-self: flex-start;
}

.contacts-list__pagination {
  display: flex;
  justify-content: center;
  margin-top: var(--oa-space-sm);
}

/* 窄屏退化为两栏：员工信息整行下移，横向不溢出。
   阈值按「主内容区可用宽度」倒推：外壳侧栏 208px + 左右内边距 48px，
   三栏（240 + 300 + 16*2 + 右栏最小约 320）约需 900px 内容宽度，对应视口约 1160px。 */
@media (max-width: 1150px) {
  .contacts-grid {
    grid-template-columns: 220px minmax(0, 1fr);
  }

  .contacts-grid > :last-child {
    grid-column: 1 / -1;
  }
}

/* 1024px 是本项目支持的最小桌面宽度，再窄则单栏顺排 */
@media (max-width: 1024px) {
  .contacts-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .contacts-grid > :last-child {
    grid-column: auto;
  }
}
</style>
