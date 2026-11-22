<script setup lang="ts">
/**
 * 组织通讯录（`/contacts`）——页头 + 三栏（组织架构 / 员工列表 / 员工信息与沟通）。
 *
 * 数据通路（只走真实接口，接口层不放演示数据，与 api/leave.ts、api/travel.ts 同口径）：
 *   - `getDepartmentTree()`                    → 部门树（复用现有接口）
 *   - `getContacts({ page, size, search, departmentCode })` → 在职员工分页
 *   - `getContact(id)`                         → 选中员工的详情（离职/不存在为 404）
 * 因此本页四条状态（加载中 / 异常 / 空数据 / 权限不足）都有真实代码路径。
 *
 * 两条业务红线：
 *   1. 联系方式不编造：电话 / 邮箱以接口返回为准，`null` 一律显示「未填写」，
 *      不做任何演示数据填充、也不从别处推断。
 *   2. 「发起沟通」进入即时通讯的单聊：调用 `POST /conversations/direct`（同一对在职员工
 *      幂等，只会有一个会话），成功后跳 `/im/<会话id>`，不在这里伪造一个可发送的输入框。
 *
 * 契约要点（`organization-contacts-v1.md`）：
 *   - `search` 匹配**姓名或工号**；`departmentCode` 省略=全公司，指定部门**只含直属员工**；
 *   - 接口只返回**在职**员工，所以「在职状态」不会来自响应字段（详见模板内注释）。
 *
 * 权限：`/contacts` 路由只要求登录（`meta.requiresAuth`），所以所有登录用户都能访问本页；
 * 若后端将来按部门 / 角色收紧可见范围并返回 403，走「权限不足」分支，不渲染任何数据。
 */
import { computed, onBeforeUnmount, ref, watch, type CSSProperties } from 'vue'
import { message } from 'ant-design-vue'
import { useRoute, useRouter } from 'vue-router'
import { openDirectConversation } from '../../api/im'
import { ApiError } from '../../api/http'
import { getContact, getContacts, getDepartmentTree } from '../../api/organization'
import OaPanelCard from '../../components/OaPanelCard.vue'
import { oaFont, oaPaginationDefaults } from '../../theme'
import type { ContactEmployee, DepartmentNode } from '../../types/organization'

/** 虚拟根节点 key：代表「全部」，与真实部门的 `dept-<id>` 区分开 */
const ALL_DEPARTMENTS_KEY = 'dept-all'
/** 员工列表每页条数：与分页令牌保持一致，避免页面自己发明一套分页尺寸 */
const EMPLOYEE_PAGE_SIZE = oaPaginationDefaults.defaultPageSize
/** 姓名搜索防抖时长（毫秒）：边输入边查，但不至于每敲一个字打一次接口 */
const SEARCH_DEBOUNCE_MS = 300

/** 「发消息」成功后跳转到即时通讯的该会话；`route` 用于全局搜索的 `?employee=` 深链 */
const router = useRouter()
const route = useRoute()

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
const contacts = ref<ContactEmployee[]>([])
const listTotal = ref(0)
const listPage = ref(1)
const keyword = ref('')

// ---- 当前筛选条件 / 选中员工 ----
const activeDepartmentCode = ref<string | null>(null)
const activeDepartmentName = ref('全部')
const selectedEmployeeId = ref<number | null>(null)

/**
 * 全局搜索结果用 `?employee=<id>` 深链进来的人。
 * 他不一定在当前页的列表里（列表分页 + 部门筛选），所以要让 `syncSelection` 别把他换掉。
 */
const deepLinkedEmployeeId = ref<number | null>(null)

/** 接口返回 403：整页只显示权限说明，不渲染部门与员工数据 */
const permissionDenied = ref(false)

// ---- 右栏：选中员工详情（声明放在使用之前，避免 TDZ） ----
const contactDetail = ref<ContactEmployee | null>(null)
const detailLoading = ref(false)
const detailNotice = ref('')
let detailRequestSeq = 0

const listContact = computed<ContactEmployee | null>(
  () => contacts.value.find((item) => item.id === selectedEmployeeId.value) ?? null,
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
    // 真实接口返回 deptCode；Mock 与存量页面用的是旧字段名 code，这里在边界处归一
    code: node.deptCode ?? node.code,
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

async function loadContacts(): Promise<void> {
  const requestSeq = ++listRequestSeq
  listLoading.value = true
  listError.value = null

  try {
    const result = await getContacts({
      page: listPage.value,
      size: EMPLOYEE_PAGE_SIZE,
      // 契约：search 同时匹配姓名与工号（不是员工管理接口的 name）
      search: keyword.value.trim() || undefined,
      departmentCode: activeDepartmentCode.value ?? undefined,
    })
    if (disposed || requestSeq !== listRequestSeq) return
    const records = Array.isArray(result.records) ? result.records : []
    contacts.value = records
    listTotal.value = typeof result.total === 'number' ? result.total : records.length
    syncSelection()
  } catch (error) {
    if (disposed || requestSeq !== listRequestSeq) return
    contacts.value = []
    listTotal.value = 0
    selectedEmployeeId.value = null
    clearContactDetail()
    detailRequestSeq += 1
    listError.value = describeError(error, '通讯录加载')
  } finally {
    if (!disposed && requestSeq === listRequestSeq) listLoading.value = false
  }
}

/**
 * 右栏展示对象。
 *
 * 列表接口已经返回了全部展示字段，详情接口用于「拿到最新一条 + 处理离职 404」：
 * 详情未到达或失败时退回列表行（避免选中瞬间右栏空一下），两者都没有才是 null。
 */
const selectedEmployee = computed<ContactEmployee | null>(() => {
  const detail = contactDetail.value
  if (detail && detail.id === selectedEmployeeId.value) return detail
  return listContact.value
})

/** 选中的员工不在新一页数据里时回退到第一条，避免右栏停留在「上一页的人」 */
function syncSelection() {
  if (contacts.value.some((item) => item.id === selectedEmployeeId.value)) {
    // 深链的人已经出现在列表里，之后按正常规则跟随列表
    deepLinkedEmployeeId.value = null
    return
  }
  // 深链进来的人可能不在当前页：保留选中，不要被换成第一行
  if (deepLinkedEmployeeId.value !== null && selectedEmployeeId.value === deepLinkedEmployeeId.value) return
  const first = contacts.value[0]
  selectedEmployeeId.value = first ? first.id : null
  if (first) void loadContactDetail(first.id)
  else clearContactDetail()
}

/** 全局搜索跳过来时按 `?employee=` 选中并加载该员工（详情接口能拿到列表外的同事） */
function applyEmployeeDeepLink() {
  const raw = route.query.employee
  const id = Number(typeof raw === 'string' ? raw : '')
  if (!Number.isInteger(id) || id <= 0) return
  deepLinkedEmployeeId.value = id
  selectedEmployeeId.value = id
  void loadContactDetail(id)
}

function clearContactDetail() {
  contactDetail.value = null
  detailNotice.value = ''
}

/**
 * 取选中员工的详情。
 * 契约：离职或不存在返回 404 —— 这种情况**如实说明**，不回退去用列表里可能已过期的行。
 */
async function loadContactDetail(id: number) {
  const requestSeq = ++detailRequestSeq
  detailLoading.value = true
  detailNotice.value = ''
  contactDetail.value = null
  try {
    const data = await getContact(id)
    if (disposed || requestSeq !== detailRequestSeq) return
    contactDetail.value = data
  } catch (error) {
    if (disposed || requestSeq !== detailRequestSeq) return
    if (error instanceof ApiError && error.status === 404) {
      detailNotice.value = '该员工已离职或不存在，无法查看通讯录信息。'
    } else {
      detailNotice.value = describeError(error, '员工详情加载')
    }
  } finally {
    if (!disposed && requestSeq === detailRequestSeq) detailLoading.value = false
  }
}

/** 用户自己改筛选/翻页/搜索时，深链的「保留选中」立刻失效（否则右栏会长期停在不属于当前筛选的人） */
function clearEmployeeDeepLink() {
  deepLinkedEmployeeId.value = null
}

function selectEmployee(id: number) {
  // 用户自己点选后，深链的「保留选中」不再生效
  deepLinkedEmployeeId.value = null
  selectedEmployeeId.value = id
  void loadContactDetail(id)
  // 选中项同步到 URL：这样从搜索再点同一个人时 URL 会真实变化，深链 watch 能生效（否则重复导航是空操作）
  if (route.query.employee !== String(id)) {
    void router.replace({ query: { ...route.query, employee: String(id) } })
  }
}

/**
 * 「发消息」：创建或复用与该同事的单聊，然后跳到即时通讯的该会话。
 * 契约保证同一对在职员工重复发起只会得到同一个会话，所以重复点击不会建出两条会话。
 */
const openingDirect = ref(false)

async function startDirectConversation() {
  const employee = selectedEmployee.value
  if (!employee || openingDirect.value) return
  openingDirect.value = true
  try {
    const conversationId = await openDirectConversation(employee.id)
    await router.push(`/im/${conversationId}`)
  } catch (error) {
    message.error(error instanceof ApiError ? error.message : '无法打开会话，请稍后重试')
  } finally {
    openingDirect.value = false
  }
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
  clearEmployeeDeepLink()
  void loadContacts()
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
  clearEmployeeDeepLink()
  void loadContacts()
}

function onPageChange(nextPage: number) {
  listPage.value = nextPage
  clearEmployeeDeepLink()
  void loadContacts()
}

/** 部门树失败时的整页重试：先回到「全部」，保证树与列表的筛选条件一致 */
function retryAll() {
  resetToAllDepartments()
  listPage.value = 1
  void loadDepartmentTree()
  void loadContacts()
}

watch(keyword, () => {
  clearSearchTimer()
  searchTimer = setTimeout(() => {
    searchTimer = null
    listPage.value = 1
    clearEmployeeDeepLink()
    void loadContacts()
  }, SEARCH_DEBOUNCE_MS)
})

onBeforeUnmount(() => {
  detailRequestSeq += 1
  disposed = true
  clearSearchTimer()
})

void loadDepartmentTree()
void loadContacts()
// 全局搜索跳过来（`?employee=<id>`）：按它选中同事；之后 URL 变化也要跟着切
applyEmployeeDeepLink()
watch(
  () => route.query.employee,
  (raw) => {
    // 用户点选同事时我们会把选中项同步进 URL（见 selectEmployee），
    // 那种变化不需要再走一次深链逻辑，否则「保留选中」的豁免又会粘回来。
    const id = Number(typeof raw === 'string' ? raw : '')
    if (Number.isInteger(id) && id === selectedEmployeeId.value) return
    applyEmployeeDeepLink()
  },
)

/** 头像圈显示姓氏：中文取首字，拉丁字母转大写 */
function avatarText(name: string): string {
  const trimmed = name.trim()
  return trimmed ? trimmed.slice(0, 1).toUpperCase() : '?'
}
</script>

<template>
  <div class="contacts-page" :style="pageStyle">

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
          placeholder="输入姓名或工号搜索"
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
              <a-button @click="loadContacts">重试</a-button>
            </template>
          </a-result>
          <!-- 加载中与空数据互斥：上面是 v-if / v-else-if 链 -->
          <a-empty v-else-if="!contacts.length" description="没有找到匹配的员工" />
          <ul v-else class="employee-list">
            <li v-for="employee in contacts" :key="employee.id">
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
                  <span class="employee-item__position">{{ employee.positionName || '未填写' }}</span>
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
          <!--
            分支依据「有没有选中的人」（selectedEmployeeId），不是「资料到没到」：
            从全局搜索深链进来的人可能不在当前页列表里，若按资料判断，
            详情加载中与 404 说明都会被下面的通用空态吞掉。
          -->
          <template v-if="selectedEmployeeId">
            <!--
              详情接口 404（离职 / 不存在）或加载失败时：只给说明，**不展示列表里可能已过期的资料**，
              避免把「已经离职的同事」当成在职员工展示出来。
            -->
            <a-alert
              v-if="detailNotice"
              class="profile__notice"
              type="warning"
              show-icon
              message="无法显示该同事的通讯录信息"
              :description="detailNotice"
            />
            <a-descriptions v-else-if="detailLoading && !listContact" :column="1" size="small">
              <a-descriptions-item label="加载中">正在获取员工信息…</a-descriptions-item>
            </a-descriptions>

            <template v-else-if="selectedEmployee">
            <div class="profile">
              <a-avatar :size="64" class="profile__avatar">
                {{ avatarText(selectedEmployee.name) }}
              </a-avatar>
              <div class="profile__text">
                <h2 class="profile__name">{{ selectedEmployee.name }}</h2>
                <p class="profile__meta">
                  {{ selectedEmployee.departmentName }} · {{ selectedEmployee.positionName || '未填写' }}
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
                {{ selectedEmployee.positionName || '未填写' }}
              </a-descriptions-item>
              <!--
                契约只返回**在职**员工（离职员工查详情是 404），响应里没有状态字段，
                所以这里固定展示「在职」，不去读一个不存在的字段、也不推断离职态。
              -->
              <a-descriptions-item label="在职状态">
                <a-tag color="success">在职</a-tag>
              </a-descriptions-item>
            </a-descriptions>

            <!-- 联系方式：一律以接口返回为准；null 显示「未填写」，不编造、不从别处推断 -->
            <a-divider orientation="left" class="profile__divider">
              <PhoneOutlined /> 联系方式
            </a-divider>
            <a-descriptions :column="1" size="small">
              <a-descriptions-item label="电话">
                <span v-if="selectedEmployee.phone" class="contacts-value">{{ selectedEmployee.phone }}</span>
                <span v-else class="contacts-muted">未填写</span>
              </a-descriptions-item>
              <a-descriptions-item label="邮箱">
                <span v-if="selectedEmployee.email" class="contacts-value">{{ selectedEmployee.email }}</span>
                <span v-else class="contacts-muted">未填写</span>
              </a-descriptions-item>
            </a-descriptions>
            <p class="contacts-hint">「未填写」表示该同事尚未登记联系方式，可线下联系或请其在个人中心补充。</p>

            <!-- 沟通区域：进入即时通讯与该同事的单聊（POST /conversations/direct 对同一对员工幂等） -->
            <a-divider orientation="left" class="profile__divider">
              <MessageOutlined /> 发起沟通
            </a-divider>
            <div class="profile__message">
              <span class="contacts-value">与 {{ selectedEmployee.name }} 单聊</span>
              <a-button
                class="profile__send"
                type="primary"
                :loading="openingDirect"
                @click="startDirectConversation"
              >
                发消息
              </a-button>
            </div>
            </template>

            <!-- 有选中的人、但详情与列表行都还没到（深链到列表外的同事时会出现）：给加载提示而不是通用空态 -->
            <a-empty v-else description="正在获取员工信息…" />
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
  flex: 1;
  flex-direction: column;
  gap: var(--oa-content-gap);
  min-height: 0;
}

/* 三栏：组织架构 240px / 员工列表 300px / 员工信息自适应。
   这里只写布局（列宽、对齐），颜色、圆角、间距全部走 --oa-* 令牌。 */
/* 三栏铺满内容区高度：卡片高度由网格拉伸决定，列内溢出由 .contacts-column__body 自己滚。
   `grid-template-rows: minmax(0, 1fr)` 是关键：不写的话行高由内容撑，
   分页那块会把整页顶出视口（实测多出 32px）。 */
.contacts-grid {
  display: grid;
  flex: 1;
  grid-template-columns: 240px 300px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  gap: var(--oa-space);
  min-height: 0;
}

/* 联系方式取值：与「未填写」的弱化色区分开，真实值用正常文本色 */
.contacts-value {
  color: var(--oa-text);
}

/* 右栏「无法显示该同事信息」的说明条：与资料区留出间距 */
.profile__notice {
  margin-bottom: var(--oa-space-sm);
}
/* 每栏内容各自滚动，避免中栏的长列表把右栏顶出视口 */
/* 面板主体在本页要参与纵向 flex：员工列表列里除了可滚动的内容区，还有一个分页兄弟节点，
   内容区不能吃满 100%（否则分页被顶出视口，实测多出 32px）。 */
.contacts-grid :deep(.oa-panel__body) {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

/* 列内滚动：高度由卡片决定（不再用 max-height: 60vh 这种魔数） */
.contacts-column__body {
  flex: 1;
  min-height: 0;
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
