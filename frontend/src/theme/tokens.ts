import type { ThemeConfig } from 'ant-design-vue/es/config-provider/context'

/**
 * OA 品牌设计令牌（唯一来源 / single source of truth）
 *
 * 所有页面、组件必须从这里取值，禁止在各业务页面里硬编码同一套颜色、圆角、
 * 间距和字号。新增视觉常量请先加到这里，再在页面里引用。
 *
 * 设计基线：桌面 Web，最小支持宽度 1024px，主内容区按 1440 / 1920 适配。
 */

/** 品牌色。沿用现有 OA 蓝色系（--oa-primary），保持“简洁、专业”的企业观感。 */
export const oaBrand = {
  /** 主色：按钮、链接、选中态、进度条 */
  primary: '#1f5ed6',
  primaryHover: '#3d78e0',
  primaryActive: '#164cb4',
  /** 主色浅底：选中行、选中菜单、Tag 背景 */
  primarySoft: '#eef4ff',
  primarySofter: '#f5f8ff',
  primaryBorder: '#a9c4f2',
  /** 深色导航底色（沿用登录页左侧渐变） */
  navy: '#17345c',
  navyDeep: '#0f2b50',
  /** 铺在品牌主色上的文字 / 图标颜色 */
  onPrimary: '#ffffff',
} as const

/** 语义色。与审批状态颜色保持一致，业务状态请使用 approval-status.ts。 */
export const oaSemantic = {
  success: '#1f9254',
  successSoft: '#eaf7ef',
  successBorder: '#b7e2c6',
  warning: '#c47f17',
  warningSoft: '#fdf6e7',
  warningBorder: '#f0d9a6',
  error: '#c8443c',
  errorSoft: '#fdeeee',
  errorBorder: '#f0c0bc',
  info: oaBrand.primary,
  infoSoft: oaBrand.primarySoft,
  infoBorder: oaBrand.primaryBorder,
} as const

/** 中性色阶。文字层级、边框、分隔线统一走这里。 */
export const oaNeutral = {
  /** 标题文字 */
  textStrong: '#172033',
  /** 正文文字 */
  text: '#38455c',
  /** 次要说明文字 */
  textSecondary: '#68768b',
  /** 占位符 / 禁用 / 辅助说明 */
  textTertiary: '#8a95a5',
  textQuaternary: '#b4bdcb',
  placeholder: '#a3adbd',
  border: '#d9e1ec',
  borderSecondary: '#e1e7ef',
  borderLight: '#e8edf5',
  /** 页面底色 */
  bgLayout: '#f3f6fb',
  /** 卡片 / 表格 / 侧边栏底色 */
  bgContainer: '#ffffff',
  /** 表头 / 描述列表标签底色 */
  bgMuted: '#f7f9fc',
  bgDisabled: '#f3f5f9',
} as const

/** 字体与字号。中文优先，Windows / macOS 均能命中系统中文字体。 */
export const oaFont = {
  family:
    '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Segoe UI", Roboto, system-ui, -apple-system, sans-serif',
  sizeHeading1: 28,
  /** 一级页面标题 / 统计数值 */
  sizeDisplay: 24,
  sizeHeading3: 20,
  sizeTitle: 20,
  sizeHeading: 16,
  /** 卡片标题 */
  sizeCardTitle: 15,
  size: 14,
  sizeSmall: 13,
  sizeCaption: 12,
  /** 极小号：只做说明的辅助标记（如工作台快捷入口的「待开放」小标），不要用于正文 */
  sizeMicro: 11,
  lineHeight: 1.6,
} as const

/** 圆角。卡片 / 弹窗用 lg，控件用 base，Tag 等小元素用 sm。 */
export const oaRadius = {
  xs: 4,
  sm: 6,
  base: 8,
  lg: 12,
} as const

/** 间距刻度。页面纵向节奏统一按 4 的倍数。 */
export const oaSpacing = {
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 24,
  xl: 32,
} as const

/** 页面骨架尺寸，与 AppLayout 布局常量保持一致（数值对齐 V1 设计稿）。 */
export const oaLayout = {
  /** 顶栏高度 */
  headerHeight: 56,
  /** 左侧导航宽度基线（保留数值形式，供需要 px 的场景使用） */
  siderWidth: 208,
  /**
   * 左侧导航**实际**渲染宽度：按参考设计稿「左侧栏约占页面 16%」做比例式宽度。
   * 下限 220px 保证 1024px 基线仍可读；上限 264px 避免超宽屏侧栏抢走主内容宽度。
   * 该值作为字符串直接交给 `a-layout-sider` 的 `width`（antd 对非数字宽度原样透传）。
   */
  siderWidthFluid: 'clamp(220px, 16vw, 264px)',
  /** 主内容区左右内边距 */
  pagePaddingInline: 24,
  /** 主内容区上下内边距 */
  pagePaddingBlock: 20,
  /** 卡片 / 区块之间的默认间距 */
  contentGap: 16,
  /** 主内容最大宽度，避免超宽屏内容过于发散 */
  contentMaxWidth: 1600,
} as const

/**
 * 应用外壳配色（深色侧边栏 + 白色顶栏），对齐 V1 设计稿。
 *
 * 注意：侧边栏是深底，导航项的「选中」是**白底深字**的胶囊，
 * 因此不能直接沿用浅色主题的 Menu 令牌，见下方 `oaTheme.components.Menu`。
 */
export const oaShell = {
  siderBg: '#141f33',
  siderLogoText: '#ffffff',
  siderItemText: '#a7b4c8',
  siderItemTextHover: '#ffffff',
  siderItemTextActive: '#172033',
  siderItemBgHover: 'rgba(255, 255, 255, 0.08)',
  siderItemBgActive: '#ffffff',
  /**
   * 侧栏分组标题（工作台 / 协同办公 / 个人 / 系统管理）。
   * 比 `siderItemText` 更暗一档：形成「分组标签 < 条目标题」的层级，不抢条目注意力。
   */
  siderGroupTitle: '#6d7c94',
  headerBg: '#ffffff',
  headerBorder: '#eef1f6',
  /** 顶栏搜索框底色 */
  searchBg: '#f4f6fa',
  /** 页面底色（与 oaNeutral.bgLayout 一致） */
  pageBg: '#f4f6fb',
  cardBorder: '#eef1f6',
  cardShadow: '0 1px 2px rgba(15, 43, 80, 0.04)',
  /** 浮层（下拉 / 弹窗）阴影 */
  popupShadow: '0 6px 20px rgba(15, 43, 80, 0.12)',
} as const

/**
 * 统计卡片的柔和底色（设计稿里的蓝 / 绿 / 紫三色）。
 * 数值越大越"提示"，不要用于常规信息卡。
 */
export const oaToneSurface = {
  blue: '#eef4ff',
  green: '#eaf7ef',
  purple: '#f2eeff',
  /** 紫色档位的图标底色（绿色档位复用 oaSemantic.success） */
  purpleIcon: '#6b4ee6',
} as const

/**
 * 审批流程节点头像上的状态角标尺寸。
 *
 * 角标不在任何 Ant Design Vue 组件里，也没有对应令牌，所以按规范第 4 节
 * 「需要新的视觉常量时先加进 tokens.ts」在这里登记，再由 css-variables.ts 映射成 CSS 变量。
 */
export const oaProcessBadge = {
  /** 角标直径 */
  size: 18,
  /** 角标内图标字号 */
  iconSize: 10,
  /** 相对头像右下角的外扩距离 */
  offset: -3,
} as const

/**
 * 表格默认配置（**只放 `a-table` 自己的 props**，可直接 `v-bind`）。
 *
 * 密度说明：ant-design-vue 4.2.6 的 Table **没有**组件级 token
 * （`table/style/index.d.ts` 的 `ComponentToken` 为空接口），
 * 单元格内边距由全局 token 派生：`tablePaddingVertical = padding`、
 * `tablePaddingVerticalMiddle = paddingSM`、`tablePaddingHorizontal = padding`。
 * 因此“表格密度”通过两层控制：全局间距 token（见 oaTheme.token）+ 这里的 `size`。
 *
 * OA 的列表以“扫读状态”为主，统一用 middle：
 * 比 large 紧凑，又保留可点击行高；明细/日志类页面可显式传 `size="small"`。
 */
/**
 * 即时通讯（单聊）气泡与消息流。
 *
 * 自己的气泡**刻意不用品牌主色**：气泡、头像、描边、主按钮如果都是同一种蓝，
 * 整屏会显得廉价（用户明确反馈过）。这里用主色的浅 tint + 深蓝文字，错开层次。
 */
export const oaChat = {
  /** 自己的气泡底色 */
  bubbleMine: '#d8e5ff',
  /** 自己气泡上的文字 */
  bubbleMineText: oaBrand.primaryActive,
  /** 对方气泡底色与描边 */
  bubblePeer: oaNeutral.bgContainer,
  bubblePeerBorder: oaNeutral.borderLight,
  /** 消息流底色（气泡浮在其上） */
  stream: oaNeutral.bgLayout,
  /** 日期 / 系统提示的小药丸底色 */
  dayChip: 'rgba(15, 43, 80, 0.06)',
} as const

export const oaTableDefaults = {
  size: 'middle' as const,
  bordered: false,
} as const

/**
 * 分页默认配置（**只放分页 props**，用于 `:pagination="oaPaginationDefaults"`
 * 或独立的 `<a-pagination v-bind="oaPaginationDefaults" />`）。
 *
 * 与 `oaTableDefaults` 分开，是为了两者都能被直接 `v-bind`：
 * 把分页字段混进表格对象会让 `v-bind="oaTableDefaults"` 往 `<a-table>` 上传入无效 props。
 */
export const oaPaginationDefaults = {
  showSizeChanger: true,
  defaultPageSize: 10,
  // 不能写成只读元组：`a-table` / `a-pagination` 的 pageSizeOptions 需要可变数组，
  // 否则 `:pagination="oaPaginationDefaults"` 会报 TS2322。
  pageSizeOptions: ['10', '20', '50', '100'] as string[],
} as const

/**
 * 表单默认布局：标签右对齐、固定标签宽度，保证同模块内多个表单纵向对齐。
 * 窄容器（Drawer / 弹窗内）改用 `layout="vertical"`。
 *
 * 表单项之间的纵向间距由全局 token `marginLG` 控制（form 样式取 `token.marginLG`），
 * 4.2.6 的 Form 同样没有组件级 token，所以不要在页面里重复写 margin-bottom。
 */
export const oaFormDefaults = {
  layout: 'horizontal' as const,
  labelAlign: 'right' as const,
  labelCol: { style: { width: '110px' } },
} as const

/**
 * 按钮规范：
 * - 每个区域只允许一个 `type="primary"`（主操作）；
 * - 次要操作用默认按钮；
 * - 危险操作使用 `danger`，且必须二次确认（Popconfirm / Modal.confirm）；
 * - 表格行内操作使用 `type="link"` + `size="small"`。
 *
 * 注意：ant-design-vue 4.2.6 的 Button 也没有组件级 token，
 * 字重与内边距在样式中写死，无法通过 ConfigProvider 调整，
 * 因此按钮规范以「约定 + props」落地，而不是主题令牌。
 */
export const oaButtonSpec = {
  primaryPerRegion: 1,
  tableRowSize: 'small' as const,
  dangerNeedsConfirm: true,
} as const

/**
 * 全局 Ant Design Vue 主题。
 *
 * 重要（ant-design-vue 4.2.6 的实测限制）：
 * 该版本的**组件级 token 与 React 版 antd v5 命名不同**，且多数组件没有组件级 token。
 * - 有组件级 token：Layout（`colorBgHeader`/`colorBgBody`/`colorBgTrigger`）、
 *   Menu（`colorItemBg*` / `colorItemText*` / `radiusItem` / `itemMarginInline` 等）；
 * - **没有**组件级 token：Table、Card、Form、Badge、Input、Pagination、Descriptions、
 *   Tag、Button、Timeline、Modal、Select、Upload、Empty。
 *
 * 因此主题定制**以全局 token（`ThemeConfig.token`）为主**；
 * 这些组件的密度、间距、颜色由全局 token 派生（例如 Table 取 `padding` / `paddingSM`，
 * Card 取 `paddingLG`，Form 取 `marginLG`）。请勿照抄 React antd 的 token 名
 * （如 `headerBg`、`itemSelectedBg`、`cellPaddingBlock`），否则 vue-tsc 会报 TS2353。
 */
export const oaTheme: ThemeConfig = {
  token: {
    // ---- 品牌主色 ----
    colorPrimary: oaBrand.primary,
    colorPrimaryHover: oaBrand.primaryHover,
    colorPrimaryActive: oaBrand.primaryActive,
    colorPrimaryBg: oaBrand.primarySoft,
    colorPrimaryBgHover: '#e3edff',
    colorPrimaryBorder: oaBrand.primaryBorder,
    colorPrimaryText: oaBrand.primary,

    // ---- 语义色 ----
    colorSuccess: oaSemantic.success,
    colorSuccessBg: oaSemantic.successSoft,
    colorSuccessBorder: oaSemantic.successBorder,
    colorWarning: oaSemantic.warning,
    colorWarningBg: oaSemantic.warningSoft,
    colorWarningBorder: oaSemantic.warningBorder,
    colorError: oaSemantic.error,
    colorErrorBg: oaSemantic.errorSoft,
    colorErrorBorder: oaSemantic.errorBorder,
    colorErrorOutline: 'rgba(200, 68, 60, 0.12)',
    colorWarningOutline: 'rgba(196, 127, 23, 0.12)',
    colorInfo: oaSemantic.info,
    colorInfoBg: oaSemantic.infoSoft,
    colorInfoBorder: oaSemantic.infoBorder,

    // ---- 链接 ----
    colorLink: oaBrand.primary,
    colorLinkHover: oaBrand.primaryHover,
    colorLinkActive: oaBrand.primaryActive,

    // ---- 文字层级 ----
    colorTextBase: oaNeutral.textStrong,
    colorText: oaNeutral.text,
    colorTextSecondary: oaNeutral.textSecondary,
    colorTextTertiary: oaNeutral.textTertiary,
    colorTextQuaternary: oaNeutral.textQuaternary,
    colorTextDescription: oaNeutral.textTertiary,
    colorTextHeading: oaNeutral.textStrong,
    colorTextLabel: oaNeutral.text,
    colorTextPlaceholder: oaNeutral.placeholder,
    colorTextDisabled: oaNeutral.textQuaternary,

    // ---- 背景 ----
    colorBgBase: oaNeutral.bgContainer,
    colorBgContainer: oaNeutral.bgContainer,
    colorBgLayout: oaNeutral.bgLayout,
    colorBgElevated: oaNeutral.bgContainer,
    colorBgContainerDisabled: oaNeutral.bgDisabled,

    // ---- 边框与分隔 ----
    colorBorder: oaNeutral.border,
    colorBorderSecondary: oaNeutral.borderSecondary,
    colorSplit: oaNeutral.borderLight,

    // ---- 填充（表头底色、行 hover、悬停底色都由这里派生）----
    colorFillAlter: oaNeutral.bgMuted,
    colorFillQuaternary: '#f5f7fa',
    colorFillTertiary: '#f2f5fa',
    colorFillSecondary: '#eef2f7',
    controlItemBgActive: oaBrand.primarySoft,
    controlItemBgActiveHover: '#e3edff',
    controlItemBgHover: oaBrand.primarySofter,

    // ---- 字体与字号 ----
    fontFamily: oaFont.family,
    fontSize: oaFont.size,
    fontSizeSM: oaFont.sizeSmall,
    fontSizeLG: 15,
    fontSizeXL: 17,
    fontSizeHeading1: oaFont.sizeHeading1,
    fontSizeHeading2: 24,
    fontSizeHeading3: oaFont.sizeHeading3,
    fontSizeHeading4: 17,
    fontSizeHeading5: 15,
    fontSizeIcon: 14,
    lineHeight: oaFont.lineHeight,
    lineHeightSM: 1.5,
    lineHeightLG: 1.6,
    fontWeightStrong: 600,

    // ---- 圆角 ----
    borderRadius: oaRadius.base,
    borderRadiusSM: oaRadius.sm,
    borderRadiusLG: oaRadius.lg,
    borderRadiusXS: oaRadius.xs,

    // ---- 控件尺寸（桌面端 34px，比默认 32px 更适合鼠标点击）----
    controlHeight: 34,
    controlHeightSM: 28,
    controlHeightLG: 40,

    // ---- 页面间距刻度（4 的倍数）----
    // Table 单元格：tablePaddingVertical = padding，tablePaddingVerticalMiddle = paddingSM
    // Card 内边距：cardPaddingBase = paddingLG
    // Form 表单项间距：marginBottom = marginLG
    sizeUnit: 4,
    sizeStep: 4,
    padding: oaSpacing.base,
    paddingXXS: oaSpacing.xs,
    paddingXS: oaSpacing.sm,
    paddingSM: 10,
    paddingMD: 20,
    paddingLG: 20,
    paddingXL: oaSpacing.xl,
    margin: oaSpacing.base,
    marginXXS: oaSpacing.xs,
    marginXS: oaSpacing.sm,
    marginSM: oaSpacing.md,
    marginMD: 20,
    marginLG: 20,
    marginXL: oaSpacing.xl,
    paddingContentHorizontal: oaSpacing.base,
    paddingContentVertical: oaSpacing.md,
    paddingContentHorizontalLG: oaSpacing.lg,
    paddingContentVerticalLG: oaSpacing.base,

    // ---- 阴影（弹窗 / 抽屉 / 下拉）----
    boxShadow: '0 4px 16px rgba(28, 55, 92, 0.08)',
    boxShadowSecondary: '0 8px 24px rgba(28, 55, 92, 0.12)',
    boxShadowTertiary: '0 2px 8px rgba(28, 55, 92, 0.06)',

    /** 关闭线框风格，保持与现有 OA 视觉一致的轻量观感 */
    wireframe: false,
  },
  /**
   * 组件级覆盖：只使用 ant-design-vue 4.2.6 真实存在的 token（见上方说明）。
   * Layout 与 Menu 是本版本仅有的、支持完整组件级定制的布局类组件。
   */
  components: {
    Layout: {
      colorBgHeader: oaShell.headerBg,
      colorBgBody: oaShell.pageBg,
      /* 侧边栏底色由 .oa-sider 自己控制（需要深色 + 白底胶囊选中态） */
      colorBgTrigger: oaShell.siderBg,
    },
  },
}

/**
 * 深色侧边栏专用菜单主题。
 *
 * **不要把它合并进 `oaTheme`**：全局菜单令牌一旦改成深色配色，
 * 白底上的其他菜单（个人中心的分区菜单、顶栏用户下拉菜单）文字会变成浅灰，几乎看不清。
 * 深色只是「侧边栏」这一块表面的需要，所以单独一份主题，在 AppLayout 里对 sider 局部注入。
 *
 * 这是前端规范第 4 节「业务页面不得自行包 ConfigProvider」的**唯一例外**：
 * 应用外壳为自己的一块深色表面提供变体主题，属于外壳职责，不是业务页面改主题。
 */
export const oaSiderMenuTheme: ThemeConfig = {
  components: {
    Menu: {
      colorItemBg: 'transparent',
      colorItemBgHover: oaShell.siderItemBgHover,
      colorItemBgSelected: oaShell.siderItemBgActive,
      colorSubItemBg: 'transparent',
      colorItemText: oaShell.siderItemText,
      colorItemTextHover: oaShell.siderItemTextHover,
      colorItemTextSelected: oaShell.siderItemTextActive,
      colorItemTextDisabled: '#5c6b80',
      colorGroupTitle: '#7c8ba3',
      radiusItem: 8,
      radiusSubMenuItem: 8,
      itemMarginInline: 8,
      colorActiveBarWidth: 0,
      colorActiveBarHeight: 0,
      colorActiveBarBorderSize: 0,
    },
  },
}
