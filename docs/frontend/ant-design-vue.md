# Ant Design Vue 使用手册（OA Web 管理端）

> ## 强制前置动作（先读这一节）
>
> **其他 Agent 执行前端任务前，必须主动阅读本文件、[`../../AGENTS.md`](../../AGENTS.md)
> 与 [`../../frontend/AGENTS.md`](../../frontend/AGENTS.md)。**
>
> **并非所有 Agent / 工具 / 会话都会自动加载 `AGENTS.md`**，自动加载不能当作前提。
> 本文件记录的是**实测过的当前状态**（ant-design-vue 4.2.6），不是“通用 antd 经验”。
> 不确定的地方不要凭印象写，先读源码或先问，不要照抄 React 版 antd v5 的 API 与 token 名。

本文件面向 OA-System 的 `frontend/`（Vue 3 Web 管理端）。适用范围：

- ✅ Vue 3 Web 管理端
- ❌ 原生微信小程序 / 非 Vue 运行环境 —— Ant Design Vue 依赖 DOM 与 Vue 运行时，
  在小程序里无法工作。小程序端将来独立选型，与 Web 端共享的是**业务 API、数据模型、
  设计规范**，而不是 Vue UI 组件。

---

## 1. 版本与安装

仓库当前锁定（见 `frontend/package.json`）：

| 包 | 版本 |
|---|---|
| `ant-design-vue` | `^4.2.6`（已安装 4.2.6） |
| `@ant-design/icons-vue` | `^7.0.1` |
| `vue` | `^3.5.44` |
| `unplugin-vue-components` | `^32.1.0`（自动按需引入用） |

依赖已经在 `frontend/package.json` 声明好，**正常开发不需要重新安装**。
需要在新环境安装时：

```powershell
cd D:\workspace\oa-system\frontend
npm.cmd install
```

单独补装组件库（只有在任务明确要求时才做）：

```powershell
npm.cmd install ant-design-vue@4.2.6 @ant-design/icons-vue@7.0.1
```

> ⚠️ 不要擅自升级 ant-design-vue 大版本。4.x 与 5.x 的组件级 token 覆盖范围不同，
> 升级会连带影响本文件的「已知限制」一节，必须作为独立任务评估。

---

## 2. 主题配置

### 2.1 主题在哪里、由谁注入

| 关注点 | 位置 |
|---|---|
| 令牌唯一来源 | `frontend/src/theme/tokens.ts` |
| 审批状态色唯一来源 | `frontend/src/theme/approval-status.ts` |
| 统一出口 | `frontend/src/theme/index.ts` |
| 主题注入组件 | `frontend/src/theme/OaThemeProvider.vue` |
| 注入点（**仅此一处**） | `frontend/src/App.vue` |

`OaThemeProvider.vue` 内部就是一次 `ConfigProvider`：

```vue
<script setup lang="ts">
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { oaTheme } from './tokens'

defineOptions({ name: 'OaThemeProvider' })
</script>

<template>
  <a-config-provider :theme="oaTheme" :locale="zhCN">
    <slot />
  </a-config-provider>
</template>
```

`App.vue` 中挂载一次：

```vue
<script setup lang="ts">
import OaThemeProvider from './theme/OaThemeProvider.vue'
</script>

<template>
  <OaThemeProvider>
    <RouterView />
  </OaThemeProvider>
</template>
```

**规则：业务页面不得再包 `<a-config-provider>`，也不得在页面里覆盖主题令牌。**
唯一的例外是应用外壳自己：`AppLayout.vue` 在深色侧边栏内部再包一层
`<a-config-provider :theme="oaSiderMenuTheme">`，只为侧栏这块深色表面提供菜单变体主题
（`tokens.ts` 已注明该例外，业务页面不要效仿）。
需要新的视觉常量时改 `tokens.ts`，不要就地写 CSS。

### 2.2 `oaTheme` 的结构

`oaTheme` 的类型是 `ThemeConfig`（`ant-design-vue/es/config-provider/context`），只有两个字段在用：

```ts
export const oaTheme: ThemeConfig = {
  token: { /* 全局令牌：颜色、字号、圆角、控件高度、间距、阴影 */ },
  components: { /* 组件级覆盖：只写 4.2.6 真实存在的组件级 token */ },
}
```

| 层级 | 类型 | 作用范围 |
|---|---|---|
| `token` | `Partial<AliasToken>` | **全局**，所有组件共享，是主题定制的主战场 |
| `components.X` | `Partial<ComponentTokenMap[X]> & Partial<AliasToken>` | **只影响 X 组件**（在该组件的样式函数里覆盖同名令牌） |

`tokens.ts` 里的令牌来源（业务页面一律从这里取值，不要自己写十六进制）：

| 导出 | 内容 |
|---|---|
| `oaBrand` | `primary` / `primaryHover` / `primaryActive` / `primarySoft` / `primarySofter` / `primaryBorder` / `navy` / `navyDeep` / `onPrimary` |
| `oaSemantic` | `success` / `successSoft` / `successBorder` / `warning` / `warningSoft` / `warningBorder` / `error` / `errorSoft` / `errorBorder` / `info` / `infoSoft` / `infoBorder` |
| `oaNeutral` | `textStrong` / `text` / `textSecondary` / `textTertiary` / `textQuaternary` / `placeholder` / `border` / `borderSecondary` / `borderLight` / `bgLayout` / `bgContainer` / `bgMuted` / `bgDisabled` |
| `oaFont` | `family` / `sizeHeading1` / `sizeDisplay` / `sizeHeading3` / `sizeTitle` / `sizeHeading` / `sizeCardTitle` / `size` / `sizeSmall` / `sizeCaption` / `sizeMicro` / `lineHeight` |
| `oaRadius` | `xs` / `sm` / `base` / `lg` |
| `oaSpacing` | `xs` / `sm` / `md` / `base` / `lg` / `xl` |
| `oaLayout` | `headerHeight` / `siderWidth` / `siderWidthFluid` / `pagePaddingInline` / `pagePaddingBlock` / `contentGap` / `contentMaxWidth` |
| `oaShell` | 应用外壳配色（深色侧栏 + 白色顶栏）：`siderBg` / `siderLogoText` / `siderItemText*` / `siderItemBg*` / `siderGroupTitle` / `headerBg` / `headerBorder` / `searchBg` / `pageBg` / `cardBorder` / `cardShadow` / `popupShadow` |
| `oaToneSurface` | 统计卡柔和底色：`blue` / `green` / `purple` / `purpleIcon` |
| `oaProcessBadge` | 审批流程节点状态角标尺寸：`size` / `iconSize` / `offset` |
| `oaTableDefaults` | `size` / `bordered` —— **只放 `a-table` 自己的 props**，可直接 `v-bind` |
| `oaPaginationDefaults` | `showSizeChanger` / `defaultPageSize` / `pageSizeOptions` —— **只放分页 props** |
| `oaFormDefaults` | `layout` / `labelAlign` / `labelCol` |
| `oaButtonSpec` | `primaryPerRegion` / `tableRowSize` / `dangerNeedsConfirm` |
| `oaTheme` | 全局 `ThemeConfig`（结构见下一小节），由 `OaThemeProvider.vue` 注入 |
| `oaSiderMenuTheme` | **深色侧边栏专用**的 `ThemeConfig` 变体，只在 `AppLayout.vue` 的 `a-layout-sider` 内部注入（`AppLayout.vue:180`）；业务页面不要使用 |

> `oaShell` / `oaToneSurface` / `oaProcessBadge` 同时被 `src/theme/css-variables.ts` 映射成
> `--oa-*` CSS 变量，供 `.vue` 的 `<style scoped>` 与全局样式表使用（样式表无法 import TS）。
> 例如 `oaShell.searchBg` → `--oa-search-bg`（`css-variables.ts:80`），
> 当前由顶栏搜索组件 `src/components/OaGlobalSearch.vue:219` 消费。

### 2.3 如何新增令牌

**第一步**：如果是新的颜色/字号/圆角/间距常量，先在 `tokens.ts` 顶部的语义分组里加值：

```ts
// frontend/src/theme/tokens.ts

export const oaBrand = {
  primary: '#1f5ed6',
  // 新增：审批中心的强调色（示例）
  accent: '#6b4ee6',
} as const
```

**第二步**：把它接到 `oaTheme.token`（全局）或确实支持组件级 token 的 `components.X`：

```ts
// frontend/src/theme/tokens.ts

export const oaTheme: ThemeConfig = {
  token: {
    // 全局令牌名必须是 AliasToken 里真实存在的（见第 6 节）
    colorPrimary: oaBrand.primary,
    borderRadius: oaRadius.base,
    controlHeight: 34,
    padding: oaSpacing.base,
    colorFillAlter: oaNeutral.bgMuted, // 表头底色 / 行 hover 底色都由此派生
  },
  components: {
    // ✅ 4.2.6 真实存在的组件级 token（Layout / Menu）
    Layout: {
      colorBgHeader: oaNeutral.bgContainer,
      colorBgBody: oaNeutral.bgLayout,
    },
    Menu: {
      colorItemBg: oaNeutral.bgContainer,
      colorItemBgHover: oaBrand.primarySofter,
      colorItemBgSelected: oaBrand.primarySoft,
      colorItemTextSelected: oaBrand.primary,
      radiusItem: oaRadius.base,
      itemMarginInline: oaSpacing.sm,
    },
  },
}
```

**第三步**：页面里从统一出口引用，不要复制色值：

```ts
import { oaTableDefaults, oaPaginationDefaults, approvalStatusOf } from '../../theme'
```

### 2.4 ❌ 典型错误写法（会导致 `vue-tsc` 失败）

下面这些名字来自 **React 版 antd v5**，在 ant-design-vue 4.2.6 里**不存在**：

```ts
export const oaTheme: ThemeConfig = {
  components: {
    Layout: {
      headerBg: '#ffffff',        // ❌ TS2353，4.2.6 用 colorBgHeader
      bodyBg: '#f3f6fb',          // ❌ TS2353，4.2.6 用 colorBgBody
      siderBg: '#ffffff',         // ❌ TS2353，4.2.6 没有这个组件级 token
    },
    Menu: {
      itemSelectedBg: '#eef4ff',  // ❌ TS2353，4.2.6 用 colorItemBgSelected
      itemHeight: 42,             // ❌ TS2561，4.2.6 没有这个组件级 token
    },
    Table: {
      headerBg: '#f7f9fc',        // ❌ TS2353，Table 没有组件级 token
      cellPaddingBlock: 11,       // ❌ TS2353，Table 没有组件级 token
    },
  },
}
```

报错形态是 `TS2353`（对象字面量只能指定已知属性）或 `TS2561`（拼写相近提示）。
注意：**TypeScript 对每个对象字面量只报第一个多余属性**，所以修好一个还会冒出下一个，
不要以为“只错了一处”。

---

## 3. 组件导入方式

### 3.1 组件：自动按需引入，模板里直接写

`frontend/vite.config.ts`：

```ts
import Components from 'unplugin-vue-components/vite'
import { AntDesignVueResolver, ElementPlusResolver } from 'unplugin-vue-components/resolvers'

export default defineConfig(({ mode }) => ({
  plugins: [
    vue(),
    Components({
      resolvers: [
        // importStyle: false 是必须的：ant-design-vue 4.x 是 CSS-in-JS，
        // 没有按组件拆分的 css 文件；写成 'css' 会导致构建失败。
        AntDesignVueResolver({ importStyle: false, resolveIcons: true }),
        ElementPlusResolver({ importStyle: mode === 'test' ? false : 'css' }),
      ],
    }),
  ],
  // ...
}))
```

因此在 `.vue` 模板里**直接写 `a-` 前缀组件即可**，不需要 import：

```vue
<template>
  <a-button type="primary">提交</a-button>
  <a-table :columns="columns" :data-source="rows" />
</template>
```

图标同理（`resolveIcons: true`），直接用官方图标组件：

```vue
<template>
  <a-button type="primary"><template #icon><PlusOutlined /></template>发起申请</a-button>
</template>
```

**不要手改 `frontend/components.d.ts`** —— 它由插件自动生成。

### 3.2 命令式 API：必须显式 import

`message` / `notification` / `Modal.confirm` 是**函数式 API，不是模板组件**，
自动按需引入覆盖不到，必须显式导入：

```ts
import { message, notification, Modal } from 'ant-design-vue'
```

推荐用 4.x 的 hook 形式，让弹层继承当前主题与语言包（`contextHolder` 必须渲染在模板里）：

```vue
<script setup lang="ts">
import { message } from 'ant-design-vue'

const [messageApi, contextHolder] = message.useMessage()

function onSaved() {
  messageApi.success('保存成功')
}
</script>

<template>
  <contextHolder />
  <a-button type="primary" @click="onSaved">保存</a-button>
</template>
```

简单场景也可以用静态调用，例如 `message.success('保存成功')`。
4.2.6 的 `ConfigProvider` 会通过内部 `DesignTokenProvider` 把当前主题记到模块级，
静态调用渲染的弹层因此**通常也能拿到主题令牌**；但弹层渲染在应用组件树之外，
语言包等其它 `ConfigProvider` 上下文不会自动继承。
**要保证弹出的样式与语言始终与当前应用一致，统一使用上面的 hook 写法。**

### 3.3 最小可运行页面

下面是**写法示意**（`frontend/src/views/example/DemoView.vue` 这个文件在仓库中**不存在**，
仅用于展示最小页面结构；真实页面请参照 `frontend/src/views/apply/` 与
`frontend/src/views/approval/` 下的既有页面）：

`frontend/src/views/<你的模块>/XxxView.vue`（示例按 `src/views/example/` 这一层写相对路径，
实际按文件所在目录调整 `import` 层级）：

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { message } from 'ant-design-vue'
import { oaSpacing } from '../../theme'

const loading = ref(false)
const [messageApi, contextHolder] = message.useMessage()

async function reload() {
  loading.value = true
  try {
    messageApi.success('刷新成功')
  } catch {
    messageApi.error('刷新失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <contextHolder />
  <a-card title="示例页面">
    <a-space :size="oaSpacing.sm">
      <a-button type="primary" :loading="loading" @click="reload">刷新</a-button>
      <a-button>取消</a-button>
    </a-space>
  </a-card>
</template>
```

路由与菜单：**新增页面的路由改 `src/router/index.ts`，菜单改 `src/router/navigation.ts`**。
这两个文件常被其他任务改动，动手前先看 `git status`。

---

## 4. 常用组件标准写法

### 4.1 Table + 分页

```vue
<script setup lang="ts">
import { reactive, ref } from 'vue'
import type { TableColumnsType, TablePaginationConfig } from 'ant-design-vue'
import { approvalStatusOf, oaPaginationDefaults, oaTableDefaults } from '../../theme'

interface ApprovalRow {
  id: number
  title: string
  status: string
  createdAt: string
}

const rows = ref<ApprovalRow[]>([])
const loading = ref(false)

const pagination = reactive<TablePaginationConfig>({
  // 分页默认值统一来自 oaPaginationDefaults，再叠加运行时字段
  ...oaPaginationDefaults,
  current: 1,
  total: 0,
  showTotal: (total: number) => `共 ${total} 条`,
})

const columns: TableColumnsType = [
  { title: '标题', dataIndex: 'title', key: 'title', ellipsis: true },
  { title: '状态', dataIndex: 'status', key: 'status', width: 120 },
  { title: '创建时间', dataIndex: 'createdAt', key: 'createdAt', width: 180 },
]

async function load() {
  loading.value = true
  try {
    // 调用真实接口，例如 api/approval.ts
    rows.value = []
    pagination.total = 0
  } finally {
    loading.value = false
  }
}

function onTableChange(page: TablePaginationConfig) {
  pagination.current = page.current ?? 1
  pagination.pageSize = page.pageSize ?? oaPaginationDefaults.defaultPageSize
  void load()
}

void load()
</script>

<template>
  <a-table
    v-bind="oaTableDefaults"
    :columns="columns"
    :data-source="rows"
    :loading="loading"
    :pagination="pagination"
    row-key="id"
    @change="onTableChange"
  >
    <template #bodyCell="{ column, record }">
      <template v-if="column.key === 'status'">
        <a-tag :color="approvalStatusOf(record.status).color">
          {{ approvalStatusOf(record.status).label }}
        </a-tag>
      </template>
    </template>

    <!-- 空数据状态：不要只留一个表头 -->
    <template #emptyText>
      <a-empty description="暂无数据" />
    </template>
  </a-table>
</template>
```

要点：

- 表格对象和分页对象是**两个**令牌：`oaTableDefaults`（`size` / `bordered`）用
  `v-bind="oaTableDefaults"` 传给 `<a-table>`；分页默认值在 `oaPaginationDefaults`。
  不要把分页字段混进表格对象——那样 `v-bind` 会往 `<a-table>` 上传入无效 props。
- 分页有两种写法，都通过类型检查：
  - **纯客户端分页**（数据一次取回）：直接整体传
    `<a-table v-bind="oaTableDefaults" :pagination="oaPaginationDefaults" ... />`，
    或独立分页 `<a-pagination v-bind="oaPaginationDefaults" />`。
  - **服务端分页**（当前页/总数来自后端）：像上面示例那样 `{ ...oaPaginationDefaults, current, total }`。
- `row-key` 必填；列宽固定值，长文本列加 `ellipsis`。
- 自定义单元格统一用 `#bodyCell`，不要在 `columns` 里塞渲染逻辑。
- 表格密度用 `<a-table :size>` 控制（`oaTableDefaults.size` 是 `'middle'`）。
  4.2.6 的 Table **没有**组件级 token，单元格内边距由全局 `padding` / `paddingSM` 派生，
  不要试图写 `components.Table.cellPaddingBlock`。

> 💡 **为什么 `pageSizeOptions` 要特意写成 `as string[]`**
>
> `oaPaginationDefaults` 用 `as const` 声明，如果不额外标注，`pageSizeOptions` 会被推导成
> 只读元组 `readonly ['10', '20', '50', '100']`；而分页/表格的 `pageSizeOptions` prop 类型是
> **可变**的 `(string | number)[]`，只读元组赋不过去，`<a-table :pagination="oaPaginationDefaults">`
> 会报 `TS2322`、`<a-pagination v-bind="oaPaginationDefaults" />` 会报 `TS2345`。
>
> `tokens.ts` 里因此写成 `pageSizeOptions: ['10', '20', '50', '100'] as string[],`（保留其余字面量类型）。
> **维护提示**：如果你以后新增类似的「默认值常量对象」，只要里面有数组，就要么加 `as string[]` 之类的
> 可变标注，要么在使用处展开复制，不要留下只读元组给调用方踩。

### 4.2 Form + 校验

```vue
<script setup lang="ts">
import { reactive, ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { message } from 'ant-design-vue'
import { oaFormDefaults } from '../../theme'

const formRef = ref<FormInstance>()
const submitting = ref(false)
const [messageApi, contextHolder] = message.useMessage()

const model = reactive({
  title: '',
  category: undefined as string | undefined,
  reason: '',
})

const rules: Record<string, Rule[]> = {
  title: [
    { required: true, message: '请填写申请标题', trigger: 'blur' },
    { max: 50, message: '标题不能超过 50 个字', trigger: 'blur' },
  ],
  category: [{ required: true, message: '请选择申请类型', trigger: 'change' }],
  reason: [{ required: true, message: '请填写申请事由', trigger: 'blur' }],
}

async function onFinish() {
  submitting.value = true
  try {
    // 调用接口提交
    messageApi.success('提交成功')
  } catch {
    messageApi.error('提交失败，请稍后重试')
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <contextHolder />
  <a-form
    ref="formRef"
    :model="model"
    :rules="rules"
    v-bind="oaFormDefaults"
    @finish="onFinish"
  >
    <a-form-item label="申请标题" name="title">
      <a-input v-model:value="model.title" placeholder="请输入申请标题" allow-clear />
    </a-form-item>

    <a-form-item label="申请类型" name="category">
      <a-select
        v-model:value="model.category"
        placeholder="请选择"
        :options="[{ value: 'LEAVE', label: '请假' }, { value: 'EXPENSE', label: '报销' }]"
      />
    </a-form-item>

    <a-form-item label="申请事由" name="reason">
      <a-textarea v-model:value="model.reason" :rows="3" placeholder="请填写事由" />
    </a-form-item>

    <a-form-item :wrapper-col="{ offset: 4 }">
      <a-space>
        <a-button type="primary" html-type="submit" :loading="submitting">提交</a-button>
        <a-button @click="formRef?.resetFields()">重置</a-button>
      </a-space>
    </a-form-item>
  </a-form>
</template>
```

要点：

- `@finish` 只在**校验通过**后触发；校验失败走 `@finish-failed`，不要自己 `validate()` 再吞异常。
- 每个 `a-form-item` 必须有 `name`（对应 `model` 键）与 `rules`。
- `Rule` 类型从 `ant-design-vue/es/form` 导入（根入口只导出 `FormProps` / `FormItemProps` /
  `FormInstance` / `FormItemInstance`）。
- 窄容器（`a-drawer` 内）把 `layout` 改为 `"vertical"`，不要套固定标签宽。

### 4.3 Modal / 二次确认

```vue
<script setup lang="ts">
import { ref } from 'vue'
import { Modal } from 'ant-design-vue'

const open = ref(false)
const submitting = ref(false)

function confirmRemove() {
  Modal.confirm({
    title: '确认删除该申请？',
    content: '删除后不可恢复。',
    okText: '删除',
    okType: 'danger',
    cancelText: '取消',
    onOk: async () => {
      // await 接口，抛错则弹窗不关闭
    },
  })
}
</script>

<template>
  <a-button danger @click="confirmRemove">删除</a-button>

  <a-modal
    v-model:open="open"
    title="发起申请"
    :width="560"
    :confirm-loading="submitting"
    ok-text="提交"
    cancel-text="取消"
  >
    <p>表单内容</p>
  </a-modal>
</template>
```

要点：

- 4.x 用 **`open`**（`v-model:open`），不是 `visible`。
- 危险操作必须二次确认（`Modal.confirm` 或 `a-popconfirm`）。
- 弹窗内表单校验失败时**不要关闭弹窗**；`onOk` 里 `await` 接口并让异常冒出去即可。

### 4.4 审批状态：Tag / Steps / Timeline

Tag —— 状态色与文案只能来自 `approvalStatusOf`：

```vue
<template>
  <a-tag :color="approvalStatusOf(row.status).color">
    {{ approvalStatusOf(row.status).label }}
  </a-tag>

  <!-- 只显示小圆点 + 文案时用 Badge -->
  <a-badge :status="approvalStatusOf(row.status).badgeStatus" :text="approvalStatusOf(row.status).label" />
</template>
```

`a-tag` 的 `color` 支持状态色 `success` / `processing` / `error` / `warning` / `default`，
正好与 `approvalStatusMeta.color` 对齐。

Steps —— 审批进度用 `stepStatus`：

```vue
<script setup lang="ts">
import { approvalStatusOf } from '../../theme'

// 节点来自接口：七类业务的审批路径由服务端解析
// （docs/api/approval-routing-rules-2026-11.md），前端不写死层级。
// 注意申请页已不再展示「预计审批路径」（2026-11-24，提交 0a3a032），
// 这里的 flow 指的是审批详情里的实际节点。
const flow = [
  { title: '提交申请', status: 'APPROVED' },
  { title: '审批人审批', status: 'PENDING' },
  { title: '完成', status: 'DRAFT' },
]
const current = 1
</script>

<template>
  <a-steps :current="current" size="small">
    <a-step
      v-for="node in flow"
      :key="node.title"
      :title="node.title"
      :status="approvalStatusOf(node.status).stepStatus"
    />
  </a-steps>
</template>
```

Timeline —— 审批历史（`color` 传预设名或自定义色值均可）：

```vue
<script setup lang="ts">
import { approvalStatusColor, approvalStatusOf } from '../../theme'

interface HistoryItem {
  status: string
  operator: string
  actionAt: string
  comment?: string
}

defineProps<{ items: HistoryItem[] }>()
</script>

<template>
  <a-timeline>
    <a-timeline-item
      v-for="(item, index) in items"
      :key="index"
      :color="approvalStatusColor[approvalStatusOf(item.status).tone]"
    >
      <p>{{ approvalStatusOf(item.status).label }} · {{ item.operator }} · {{ item.actionAt }}</p>
      <p v-if="item.comment">{{ item.comment }}</p>
    </a-timeline-item>
  </a-timeline>
</template>
```

> 注意 `approvalStatusColor.neutral` 目前指向品牌蓝（见 `approval-status.ts` 注释），
> 中性档位（草稿/撤回/取消）在需要强调色块时请优先用默认灰，或按业务单独确认。

### 4.5 受控组件：Switch / Tabs / DatePicker

这三个组件的取值类型比业务状态宽：`a-switch` 的 `checked` 是 `string | number | boolean`，
`a-tabs` 的 `active-key` 是 `string | number`，`a-date-picker` 的 `value` 是 `string | Dayjs`。
常见的报错不在 `v-model` 本身，而在**事件回调的参数类型**和**塞错值类型**。

```vue
<script setup lang="ts">
import { ref } from 'vue'

// ✅ 直接 v-model（实测 vue-tsc 通过）
const enabled = ref<boolean>()   // <a-switch v-model:checked>
const activeTab = ref<string>()  // <a-tabs v-model:active-key>
const startDate = ref<string>()  // <a-date-picker v-model:value value-format="YYYY-MM-DD">

// ⚠️ 用 @change 时，回调参数是"声明类型"，不能直接标成 boolean / string
// a-switch 的 change 参数类型是 CheckedType = string | number | boolean
function onToggle(checked: unknown) {
  if (typeof checked === 'boolean') enabled.value = checked
}

// a-tabs 的 change 参数类型是 Key = string | number
function onTabChange(key: unknown) {
  if (typeof key === 'string') activeTab.value = key
}
</script>

<template>
  <a-switch v-model:checked="enabled" />
  <a-switch :checked="enabled" @change="onToggle" />

  <a-tabs v-model:active-key="activeTab" @change="onTabChange">
    <a-tab-pane key="mine" tab="我的申请" />
    <a-tab-pane key="todo" tab="待我处理" />
  </a-tabs>

  <a-date-picker v-model:value="startDate" value-format="YYYY-MM-DD" />
</template>
```

实测结论（都用 `vue-tsc` 在 4.2.6 上验证过）：

| 写法 | `vue-tsc` |
|---|---|
| `v-model:checked` + `ref<boolean>()` | ✅ 通过 |
| `v-model:active-key` + `ref<string>()` | ✅ 通过 |
| `v-model:value` + `ref<string>()` + `date-picker` 的 `value-format` | ✅ 通过 |
| `:checked` + `@change="(v: boolean) => ..."` | ❌ `TS2322`：`CheckedType` 不能赋给 `boolean`（函数参数逆变） |
| `:checked` + `@change="(v: unknown) => ..."` 再加类型守卫 | ✅ 通过 |
| `:value="someDate"`，`someDate` 是 `Date` | ❌ `TS2322`：`Date` 不是 `string \| Dayjs` |

要点：

- `a-date-picker` 的 `value` 类型是 **`string | Dayjs`**（`es/date-picker/dayjs.d.ts`）。
  配 `value-format="YYYY-MM-DD"` 用字符串状态是**合法且推荐**的：`resetFields()`、
  必填校验、与后端 JSON 字段直连都更省事。**不要**传 `Date` 对象，也不要无谓地自己
  `dayjs()` 转换后再拆回来。
- 需要 `@change` 里做副作用（例如切换开关后立刻请求接口）时，参数按上面的写法标
  `unknown` 再用类型守卫收窄。**不要**用 `any`，也**不要**用 `as` 断言绕过。
- `a-switch` 的取值类型宽是为了支持 `checked-value` / `un-checked-value` 传字符串或数字；
  如果你确实需要这两种值，状态就声明成对应类型，而不是硬塞 `boolean`。

#### 4.5.1 禁用不可选日期 / 整点（本项目约定）

请假、出差、加班、转正、离职这几个申请页统一只用 `:disabled-date` / `:disabled-time`
**在面板里直接禁掉**不可选项，而不是等提交时才用本地校验拦下（那样用户会白填一遍）。
实测位置：`disabledDate` 在 `LeaveApplyView.vue:89`、`TripApplyView.vue:187`、
`OvertimeApplyView.vue:125`、`RegularizationApplyView.vue:107`、`ResignationApplyView.vue:113`；
`disabledTime` 在 `LeaveApplyView.vue:121`、`TripApplyView.vue:174`、`OvertimeApplyView.vue:140`
（时间选择器的口径由 `06d3675` / `c09287b` 修正，出差与报销在 `a4de7e3` 对齐）。

`disabledDate` 返回 `true` 表示禁用；`disabledTime` 返回
`{ disabledHours?, disabledMinutes?, disabledSeconds? }`。两个回调的参数类型在这几个页面里都是
**结构化标注**（不 import `Dayjs`），直接照抄即可：

```ts
/** 只禁今天之前的日期：字符串比较，不经浏览器时区 */
function disabledDate(current: { format: (token: string) => string }): boolean {
  if (!current) return false
  return current.format('YYYY-MM-DD') < beijingToday.value
}

/** 整点粒度 + 今天已过去的整点 */
function disabledTime(current: { format: (token: string) => string } | null) {
  const nonZero = () => Array.from({ length: 60 }, (_, i) => i).filter((v) => v !== 0)
  const wholeHourOnly = { disabledMinutes: nonZero, disabledSeconds: nonZero }
  const day = current ? current.format('YYYY-MM-DD') : beijingToday.value
  if (day !== beijingToday.value) return wholeHourOnly
  const nowHour = Number(beijingNowWallClock().slice(11, 13))
  const hours = Array.from({ length: 24 }, (_, i) => i)
  return { ...wholeHourOnly, disabledHours: () => hours.filter((hour) => hour < nowHour) }
}
```

要点：

- **只设 `minute-step` 不够**：它只影响可选步长，面板仍可能带着「当前分钟」作为初值。
  要把分钟 / 秒里所有非 0 选项都禁掉，才能真正保证「整点粒度」。
- **`disabledTime` 的 `current` 可能是 `null`**（面板刚打开、还没选过任何日期时 `vc-picker`
  传的就是 `null`）。这时必须按「今天」处理，否则第一次打开面板时「今天已过去的整点」根本禁不掉，
  用户仍能点中并确定一个过去的时间 —— 这正是 `06d3675`（时间选择器未选值时不传日期导致禁不掉）
  与 `c09287b`（请假页同样处理）修掉的缺陷。
- 日期比较一律用 `YYYY-MM-DD` **字符串比较**，不要用 `new Date()` / `dayjs()` 参与比较，
  免得被浏览器时区带偏；当前时间统一取 `beijingNowWallClock()`
  （`src/utils/leave.ts:56`，人事三类在 `src/utils/staff-application.ts` 复用同一批纯函数）。
- 新增带日期时间的申请页照这一套写，并同步补一条单测断言「被禁用的整点数」或
  「可选整点数 = 24 − 当前小时」（后者在 00:xx 也有牙齿，见 `ca563f7` 的 F9）。

#### 4.5.2 字段级红字闸门与远程搜索（本项目约定）

**（1）服务端 `fieldErrors` 只能在点过提交之后才飘红。**

各申请页的表单在提交失败时会把服务端 `data.fieldErrors` 写到字段上；如果在提交前就把它们渲染出来，
用户还没填过的字段也会凭空变红。做法是加一个 `submitAttempted` 闸门（提交处理函数第一行置位、
「再填一笔」时复位），未点过提交时 `:help` 一律传 `undefined`：

```vue
<a-form-item
  label="开始时间"
  name="startTime"
  :help="submitAttempted ? fieldErrors.startTime : undefined"
  :validate-status="submitAttempted && fieldErrors.startTime ? 'error' : undefined"
/>
```

> ⚠️ **不能传 `''`**：ant-design-vue 4.2.6 把空串当成「有 help」，会吃掉 antd 自己的必填文案。
> 七个申请页都按这个口径实现（`LeaveApplyView.vue`、`TripApplyView.vue`、
> `TravelExpenseApplyView.vue`、`OvertimeApplyView.vue`、`RegularizationApplyView.vue`、
> `ResignationApplyView.vue`、`ExpenseApplyView.vue`），
> 验收用例断言「只填一个字段时红字数为 0、点提交后才出现红字」。

**（2）远程搜索（候选人）用「请求序号」守卫，不要用「loading 就 return」。**

`loading` 早退会把防抖后的新请求吞掉，先回来的**旧关键词**结果写进面板 —— 面板显示的就不是当前输入。
做法是每次发起前 `const current = ++seq`，响应回来先判 `current !== seq` 直接丢弃
（`src/views/approval/ApprovalOperationModal.vue`：300ms 防抖 + 序号守卫 + 滚动分页，
服务端分页 `size` 固定 20）。**申请页的「预计审批路径」预览已按产品决定整块移除**
（2026-11-24，提交 `0a3a032`），本条约定现在只适用于审批扩展动作弹窗这类远程搜索。

---

## 5. `approvalStatusOf` 用法

唯一来源：`frontend/src/theme/approval-status.ts`，从统一出口导出。

```ts
import { approvalStatusOf, approvalStatusOptions, approvalWorkbenchLabels } from '../../theme'

approvalStatusOf('APPROVED')
// {
//   label: '已通过',
//   tone: 'success',
//   color: 'success',        // 用于 <a-tag :color>
//   badgeStatus: 'success',  // 用于 <a-badge :status>
//   stepStatus: 'finish',    // 用于 <a-step :status>
// }

approvalStatusOf('SOMETHING_UNKNOWN')
// { label: '未知状态', tone: 'neutral', color: 'default', badgeStatus: 'default', stepStatus: 'wait' }
// —— 不抛错，页面不要因此崩溃或渲染空白

approvalStatusOptions
// [{ value: 'DRAFT', label: '草稿' }, ...]  用于筛选下拉
```

约定：

- **不要**直接写 `approvalStatusMeta[status]`，未知 key 会得到 `undefined` 并可能在模板里炸掉。
- **不要**在各业务模块自己发明状态颜色或状态文案。
- 已有的状态枚举：`DRAFT` / `PENDING` / `APPROVING` / `APPROVED` / `REJECTED` /
  `WITHDRAWN` / `CANCELLED` / `TERMINATED`。
- 同一个文件里还有**请假审批 V1** 的一套业务结果状态：`LeaveV1Status` =
  `PENDING` / `APPROVED` / `REJECTED` / `WITHDRAWN`，用 `leaveV1StatusOf(status)` 取值，
  它比 `approvalStatusOf` 多一个 `occupiesSlot`（是否占用请假时段）。请假页面只用这一套。
  注意 `PENDING` 在这一套里的文案是「审批中」，与上面历史集合的「待审批」不同 ——
  `approval-status.ts` 已注明该差异待负责人定稿，不要为此改动历史集合。
- 审批中心三个工作台的文案取 `approvalWorkbenchLabels.todo / mine / done`，
  发起按钮取 `approvalWorkbenchLabels.create`。

---

## 6. 已知限制：组件级 token 缺失与命名差异

这是本文件**最重要**的一节。ant-design-vue 4.2.6 的组件级 token 与 React 版 antd v5
**不是一套东西**，而且很多组件**根本没有**组件级 token。

### 6.1 类型规则（决定什么能写、什么会报错）

```ts
type OverrideToken = {
  [key in keyof ComponentTokenMap]: Partial<ComponentTokenMap[key]> & Partial<AliasToken>
}
```

即 `oaTheme.components.X` 接受两类名字：

1. **全局令牌名（AliasToken）** —— 任何组件下都合法，且**只影响该组件**；
2. **X 的组件级专有 token 名** —— 只有 X 真的声明了 `ComponentToken` 时才有。

写了两类都不属于的名字 → `vue-tsc` 报 `TS2353`。
另外，**全局令牌写在 `components.X` 下也不是万能的**：只有当 X 的样式代码确实读取了
该令牌时才会生效（例如 Table 的表头底色取自全局 `colorFillAlter`）。
无法通过令牌解决的视觉细节，用组件 props 或页面级 scoped CSS，不要硬套不存在的 token。

### 6.2 实测清单：有组件级 token 的组件（4.2.6）

> 依据：`frontend/node_modules/ant-design-vue/es/theme/interface/components.d.ts` 与各组件
> `style/index.d.ts` 中的 `ComponentToken` 声明。

| 组件 | 可用的组件级 token |
|---|---|
| `Layout` | `colorBgHeader`、`colorBgBody`、`colorBgTrigger` |
| `Menu` | `dropdownWidth`、`zIndexPopup`、`colorGroupTitle`、`radiusItem`、`radiusSubMenuItem`、`colorItemText`、`colorItemTextHover`、`colorItemTextHoverHorizontal`、`colorItemTextSelected`、`colorItemTextSelectedHorizontal`、`colorItemTextDisabled`、`colorDangerItemText`、`colorDangerItemTextHover`、`colorDangerItemTextSelected`、`colorDangerItemBgActive`、`colorDangerItemBgSelected`、`colorItemBg`、`colorItemBgHover`、`colorSubItemBg`、`colorItemBgActive`、`colorItemBgSelected`、`colorItemBgSelectedHorizontal`、`colorActiveBarWidth`、`colorActiveBarHeight`、`colorActiveBarBorderSize`、`itemMarginInline` |
| `Message` | `height`、`zIndexPopup` |
| `Notification` | `width`、`zIndexPopup` |
| `Steps` | `descriptionWidth` |
| `Select` | `zIndexPopup` |
| `Tabs` | `zIndexPopup` |
| `Drawer` | `zIndexPopup` |
| `Dropdown` / `Popconfirm` | `zIndexPopup` |
| `Popover` | `zIndexPopup`、`width` |
| `Tooltip` | `zIndexPopup`、`colorBgDefault` |
| `DatePicker` | `presetsWidth`、`presetsMaxWidth`、`zIndexPopup` |
| `Result` | `imageWidth`、`imageHeight` |
| `Avatar` | `containerSize`、`containerSizeLG`、`containerSizeSM`、`textFontSize`、`textFontSizeLG`、`textFontSizeSM`、`groupSpace`、`groupOverlapping`、`groupBorderColor` |
| `Calendar` | `yearControlWidth`、`monthControlWidth`、`miniContentHeight` |
| `Carousel` | `dotWidth`、`dotHeight`、`dotWidthActive` |
| `Cascader` | `controlWidth`、`controlItemWidth`、`dropdownHeight` |
| `Divider` | `sizePaddingEdgeHorizontal` |
| `Image` | `zIndexPopup`、`previewOperationSize`、`previewOperationColor`、`previewOperationColorDisabled` |
| `InputNumber` | `controlWidth`、`handleWidth`、`handleFontSize`、`handleVisible` |
| `List` | `contentWidth` |
| `Mentions` | `zIndexPopup`、`dropdownHeight`、`controlItemWidth` |
| `Slider` | `controlSize`、`railSize`、`handleSize`、`handleSizeHover`、`handleLineWidth`、`handleLineWidthHover`、`dotSize` |
| `Spin` | `contentHeight` |
| `Transfer` | `listWidth`、`listWidthLG`、`listHeight` |
| `Typography` | `sizeMarginHeadingVerticalStart`、`sizeMarginHeadingVerticalEnd` |
| `FloatButton` | `zIndexPopup` |
| 其余未列出的组件 | `ComponentToken` 为**空接口**（如 `Table`、`Card`、`Tag`、`Modal`、`Button`、`Upload`、`Empty`），或在 `ComponentTokenMap` 里声明为 `{}` / 未声明（如 `Form`、`Badge`、`Input`、`Pagination`、`Descriptions`、`Switch`、`Tree`、`TreeSelect`、`Statistic`、`PageHeader`、`Breadcrumb`、`Grid`） |

### 6.3 实测清单：**没有**组件级 token 的组件

下列组件在 4.2.6 里 `ComponentToken` 是空接口（或未声明），
**只能靠全局 token（`ThemeConfig.token`）或组件 props 控制**：

`Table`、`Card`、`Form`、`Badge`、`Input`、`Pagination`、`Descriptions`、`Tag`、
`Button`、`Timeline`、`Modal`、`Upload`、`Empty`、`Alert`、`Anchor`、`App`、`Checkbox`、
`Collapse`、`Flex`、`Progress`、`QRCode`、`Radio`、`Rate`、`Segmented`、`Skeleton`、
`Space`、`Tour`、`Tree`、`TreeSelect`、`Switch`、`Statistic`、`PageHeader`、`Breadcrumb`、
`Affix`、`Comment`、`Grid`

**替代做法（按可靠性排序）：**

1. **改全局 token**（首选）。当前 `tokens.ts` 已经这样接好了一批：

   | 组件 | 视觉项 | 实际取自的全局令牌 |
   |---|---|---|
   | `Table` | 表头底色 / 行 hover 底色 | `colorFillAlter` |
   | `Table` | 单元格纵向内边距 | `padding`（middle 档为 `paddingSM`） |
   | `Table` | 表头文字色 | `colorTextHeading` |
   | `Table` | 边框色 | `colorBorderSecondary` |
   | `Table` | 圆角 | `borderRadiusLG` |
   | `Table` | 字号 | `fontSize` |
   | `Card` | 头部底色 | `colorFillAlter` |
   | `Card` | 卡片底色 / 边框 / 圆角 | `colorBgContainer` / `colorBorderSecondary` / `borderRadiusLG` |
   | `Form` | 表单项纵向间距 | `marginLG` |
   | `Tag` | 默认底色 / 文字色 | `colorFillAlter` / `colorText` |
   | `Modal` | 头部与内容底色 | `colorBgElevated` |
   | `Pagination` | 页码方块尺寸 | `controlHeight` / `controlHeightSM` |
   | `Timeline` | 条目间距 | `padding` |
   | `Button` | 内边距 | `paddingContentHorizontal` |

   > 依据：对应组件的 `es/<组件>/style/index.js` 中 `genComponentStyleHook` 的
   > 默认 token 推导。

2. **用组件 props**。例如表格密度 `<a-table size="middle">`、
   分页 `<a-pagination :show-size-changer="true">`、`<a-card :bordered="false">`。
3. **页面级 scoped CSS**（最后手段，且要写注释说明为什么令牌做不到）。
   不要用 `!important` 大面积覆盖组件内部类名。

### 6.4 常见错名对照（React antd v5 → ant-design-vue 4.2.6）

> 下表左列全部是**反例**，它们来自 React 版 antd v5，在 ant-design-vue 4.2.6 里**不存在**。
> 这些写法**当前 `frontend/src/theme/tokens.ts` 里一行都没有**（`components` 只有 `Layout` 与
> `Menu`，用的都是右列的正确名）；列出它们只是为了让你在别处看到时能立刻认出来。

| React antd v5 写法（本项目里**错**） | 4.2.6 的正确做法 |
|---|---|
| `Layout.headerBg` / `Layout.bodyBg` | `Layout.colorBgHeader` / `Layout.colorBgBody` |
| `Layout.siderBg` / `Layout.triggerBg` | 无对应；侧栏底色用全局 `colorBgContainer` |
| `Menu.itemSelectedBg` | `Menu.colorItemBgSelected` |
| `Menu.itemSelectedColor` | `Menu.colorItemTextSelected` |
| `Menu.itemHoverBg` | `Menu.colorItemBgHover` |
| `Menu.itemColor` | `Menu.colorItemText` |
| `Menu.itemBorderRadius` | `Menu.radiusItem` / `Menu.radiusSubMenuItem` |
| `Table.headerBg` / `Table.rowHoverBg` | 都取自全局 `colorFillAlter` |
| `Table.cellPaddingBlock` / `cellPaddingInline` | 取自全局 `padding` / `paddingSM` |
| `Table.headerColor` / `borderColor` | 取自全局 `colorTextHeading` / `colorBorderSecondary` |
| `Card.headerBg` / `Card.bodyPadding` | 头部底色 `colorFillAlter`；内边距 `paddingLG` |
| `Form.labelColor` / `Form.itemMarginBottom` | 无；用全局 `colorText` / `marginLG` |
| `Descriptions.labelBg` | 无；用全局 `colorFillAlter` |
| `Tag.defaultBg` / `Tag.defaultColor` | 无；用全局 `colorFillAlter` / `colorText` |
| `Button.fontWeight` / `Button.paddingInline` | 无；字重在样式里写死，内边距用全局 `paddingContentHorizontal` |
| `Badge.dotSize` | 无；由全局 `fontSizeSM` 派生 |
| `Timeline.tailColor` / `itemPaddingBottom` | 无；间距由全局 `padding` 派生 |
| `Modal.titleFontSize` / `headerBg` / `contentBg` | 无；底色用全局 `colorBgElevated` |
| `Select.optionSelectedBg` / `optionHeight` | 无；`Select` 只有 `zIndexPopup` |
| `Input.paddingBlock` | 无；`Input` 没有组件级 token |
| `Pagination.itemSize` | 无；由全局 `controlHeight` / `controlHeightSM` 派生 |
| `Upload.*` | 无；`Upload` 没有组件级 token |
| `Empty.*` | 无；`Empty` 没有组件级 token |
| `Steps.titleFontSize` | 无；`Steps` 只有 `descriptionWidth` |
| `Message.contentPadding` | 无；`Message` 只有 `height` / `zIndexPopup` |
| `Notification.paddingMD: '16px 20px'`（历史反例，当前代码中已无此行） | 无；`Notification` 只有 `width` / `zIndexPopup`。另外 `paddingMD` 是**数字**型全局令牌，写字符串会报 `TS2322` |

---

## 7. Element Plus 共存期与迁移建议

### 7.1 当前状态：两套库共存

| 库 | 角色 | 使用位置 |
|---|---|---|
| Ant Design Vue 4.2.6 | **新的统一组件库** | `src/theme/**`、`src/App.vue` 的主题链、`src/layouts/AppLayout.vue`（应用外壳已迁移）、`src/router/navigation.ts`（图标已迁移）；后续所有新页面 |
| Element Plus ^2.14.7（本机已装 2.14.8） | **历史遗留**，当前只剩这几处 | `src/App.vue` 的 `<el-config-provider>`；`views/auth/LoginView.vue`；`views/organization/DepartmentView.vue`；`views/organization/EmployeeView.vue`；`views/error/ForbiddenView.vue`；`views/error/NotFoundView.vue`；以及 `src/assets/styles/index.css` 里的 `--el-*` 变量与 `.login-*` 样式 |

> `src/layouts/AppLayout.vue` 与 `src/router/navigation.ts` **已经迁移完成**（外壳是
> `a-layout` + `a-menu`，导航图标来自 `@ant-design/icons-vue`），不再依赖 Element Plus。
> 两套库准确的存量清单以本节表格和 `frontend/AGENTS.md` 第 11 节为准。

`vite.config.ts` 里两个 resolver 并存，**解析顺序是 Ant Design Vue 在前**：

```ts
resolvers: [
  AntDesignVueResolver({ importStyle: false, resolveIcons: true }),
  ElementPlusResolver({ importStyle: mode === 'test' ? false : 'css' }),
],
```

### 7.2 共存期规则

1. **新增代码一律 Ant Design Vue**，不再新建 Element Plus 页面。
2. 不要在同一页面里混用 `el-*` 与 `a-*`。
3. 不要调换 `main.ts` 的样式引入顺序：

   ```ts
   import 'ant-design-vue/dist/reset.css'   // 先：antd 基础 reset
   import './assets/styles/index.css'       // 后：项目样式（含 EL 兼容层）
   ```

4. **不要**在没有任务授权时迁移存量页面。

### 7.3 兼容层位置（迁移完成后删除）

`frontend/src/assets/styles/index.css` 开头附近的这一段：

```css
/* --- Ant Design Vue reset 兼容层 ----------------------------------------------
   main.ts 在项目样式之前引入了 ant-design-vue/dist/reset.css。
   该 reset 会把 html 行高、h1~h6 字重、p 外边距归一化，
   会让尚未迁移的 Element Plus 页面（登录页、工作台等）排版发生变化。
   这里显式还原浏览器默认值，保证存量页面零变化。
   存量页面全部迁移到 Ant Design Vue 后，可整段删除。 */
html { line-height: normal; }
h1, h2, h3, h4, h5, h6 { font-weight: 700; }
p { margin: 1em 0; }
```

存量页面全部迁移完成后，可连同注释**整段删除**。
`App.vue` 中的 `<el-config-provider :locale="zhCn">` 也应在同一批清理中移除。

### 7.4 迁移建议（按此顺序，逐步验证）

**已完成**（保留在此以便追溯）：

- `AppLayout.vue` 已换成 `a-layout` + `a-menu`（主题里 `Layout` / `Menu` 的组件级 token 已就位，
  收益最大的一步已经做完）；
- `router/navigation.ts` 的图标已从 `@element-plus/icons-vue` 换成 `@ant-design/icons-vue`。

**剩余步骤**：

1. 迁移 `LoginView.vue`（注意登录页大量依赖 `index.css` 里的 `.login-*` 样式与 `--el-*` 变量）；
2. 迁移组织架构两个页面（`DepartmentView.vue` / `EmployeeView.vue`）；
3. 迁移两个错误页（`views/error/ForbiddenView.vue` / `views/error/NotFoundView.vue`）；
4. 最后删除兼容层与 `.login-*` / `--el-*` 样式 → 移除 `ElementPlusResolver` →
   移除 `App.vue` 里的 `<el-config-provider>` → 卸载 `element-plus` 与 `@element-plus/icons-vue`。

每一步都要单独跑 `npm.cmd run build`，并肉眼确认页面观感没有回归。

---

## 8. 排查清单

| 现象 | 可能原因 |
|---|---|
| `TS2353` / `TS2561` 指向 `tokens.ts` 的 `components` | 用了 React antd v5 的 token 名，或该组件没有组件级 token（见第 6 节） |
| `TS2322` 报某全局令牌类型不符（例如把 `paddingMD` 写成 `'16px 20px'` 这样的字符串） | 把字符串赋给了数字型全局令牌；这类历史反例见第 6.4 节 |
| `:pagination="oaPaginationDefaults"` 报 `TS2322` / `v-bind="oaPaginationDefaults"` 报 `TS2345` | 该常量对象的数组字段被推导成了**只读元组**；`tokens.ts` 里已用 `as string[]` 处理，若有人改回去就会复现。见第 4.1 节的说明 |
| `a-switch` / `a-tabs` 的 `@change` 回调报 `TS2322`（参数不兼容） | 回调参数是 `string \| number \| boolean`（Switch）/ `string \| number`（Tabs），不能标成 `boolean` / `string`；按第 4.5 节用 `unknown` + 类型守卫 |
| `a-date-picker` 的 `:value` 报 `TS2322` | 传了 `Date` 对象；`value` 只接受 `string \| Dayjs`，配 `value-format` 用字符串 |
| 日期面板里「今天已过去的整点」仍能点中，或面板刚打开时禁不掉 | `disabledTime` 把 `current === null` 当成「不是今天」提早返回了；`null` 必须按今天处理，且分钟 / 秒的非 0 选项要全部禁掉（见第 4.5.1 节） |
| 构建报 `Could not resolve ...css`（ant-design-vue 相关） | `AntDesignVueResolver` 的 `importStyle` 被改成了 `'css'`，必须是 `false` |
| 模板里 `a-xxx` 报“未知组件” | resolver 配置被改；或该组件名不是 4.x 的（如把 `a-typography` 写成别的） |
| `message.success()` 样式与主题不一致 | 用了静态调用；改用 `message.useMessage()` + 模板里的 `contextHolder` |
| 写了 token 但视觉没变 | 该组件样式没有读取这个令牌（第 6.1 节）；换 props 或页面级 CSS |
| 存量 Element Plus 页面排版错乱 | `main.ts` 样式引入顺序被调换，或兼容层被删 |
| 页面首次加载空白 / 路由报模块不存在 | 路由里 `import()` 的页面文件不存在（别人正在改，先在 `git status` 里确认） |
| 还没点提交，字段就飘红 / antd 自己必填文案不见了 | 服务端 `fieldErrors` 被提前渲染，或 `:help` 传了 `''`（空串被当成「有 help」）；用 `submitAttempted` 闸门 + 未点提交时传 `undefined`（见第 4.5.2 节） |
| 转办 / 前加签 / 后加签 / 回退成功后再操作报 409 | 沿用了旧 `taskId`；每次扩展动作都会换成新任务，成功后必须重读列表与详情（见 [`../../frontend/AGENTS.md`](../../frontend/AGENTS.md) 第 8 节） |

自检命令：

```powershell
cd D:\workspace\oa-system\frontend
npm.cmd run typecheck   # vue-tsc --noEmit
npm.cmd run build       # = npm run typecheck && vite build
npm.cmd test            # Vitest
```

---

## 9. 相关文档

- [`../../AGENTS.md`](../../AGENTS.md) —— 仓库级协作规范（Git / 边界 / UI 技术栈红线）
- [`../../frontend/AGENTS.md`](../../frontend/AGENTS.md) —— 前端编码规范（组件、主题、页面四态、自检）
- `frontend/src/theme/tokens.ts` —— 设计令牌唯一来源（含与本节一致的实测限制注释）
- `frontend/src/theme/approval-status.ts` —— 审批状态色唯一来源
- [`../architecture/architecture-v1.md`](../architecture/architecture-v1.md) —— 后端架构与模块边界
