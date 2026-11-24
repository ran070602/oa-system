import type { Component } from 'vue'
import {
  CalendarOutlined,
  CarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  LogoutOutlined,
  MoneyCollectOutlined,
  WalletOutlined,
} from '@ant-design/icons-vue'

/**
 * 「发起申请」入口白名单（唯一来源）。
 *
 * `ApplyCenterView.vue`（入口页）与 `ApplyStubView.vue`（空壳页）共用这一份数据，
 * 避免两处各写一套中文名 / type 映射而对不上。
 *
 * 未接入的业务保持开发中标记；差旅报销当前仅提供草稿和附件，不提供审批。
 * 加班、转正、离职已接入 `/api/v1/staff-applications/{type}`（契约
 * `docs/api/staff-applications-v1.md`）的表单与提交，因此同样标为已接入；
 * 费用报销已接入 `/api/v1/expense-applications`（契约
 * `docs/api/approval-operations-implementation.md` 的「## 费用报销」）的提交，
 * 同样标为已接入（注意它与差旅报销是两个端点）。
 *
 * 「预计审批路径」板块已于 2026-11-24 按产品决定从各申请页移除，这里不再提预览。
 */

/** 申请类型的英文短横线命名，直接用于路由 `/apply/:type` */
export type ApplyType =
  | 'business-trip'
  | 'travel-expense'
  | 'expense'
  | 'leave'
  | 'overtime'
  | 'regularization'
  | 'resignation'

/** 单个申请入口 */
export interface ApplyEntry {
  /** 路由参数值 */
  type: ApplyType
  /** 业务中文名 */
  name: string
  /** 卡片上的一行说明 */
  description: string
  /** 入口图标（来自 `@ant-design/icons-vue`） */
  icon: Component
  /**
   * 是否已接入真实接口。
   * `true` → 卡片不再显示「开发中」，点进去是真实表单；
   * 未设置 → 仍显示「开发中」，点进去是空壳页。
   */
  available?: boolean
}

/** 业务分组：分组标题 + 该组下的入口 */
export interface ApplyGroup {
  /** 分组标识，用作 `v-for` 的 key */
  key: string
  /** 分组标题 */
  title: string
  entries: ApplyEntry[]
}

/** 按业务分组呈现的入口清单 */
export const applyGroups: ApplyGroup[] = [
  {
    key: 'travel',
    title: '差旅类',
    entries: [
      {
        type: 'business-trip',
        name: '出差',
        description: '出差申请与审批',
        icon: CarOutlined,
        // 已接通后端 `POST /v1/business-trips`，走独立页面而不是空壳页
        available: true,
      },
      {
        type: 'travel-expense',
        name: '差旅报销',
        description: '填写草稿、上传凭证并提交审批',
        icon: WalletOutlined,
        // 草稿、附件、提交审批与办理都已接通后端 `modules/travel`，走独立页面
        available: true,
      },
    ],
  },
  {
    key: 'finance',
    title: '财务类',
    entries: [
      {
        type: 'expense',
        name: '费用报销',
        description: '日常费用报销申请',
        icon: MoneyCollectOutlined,
        // 已接通 `/api/v1/expense-applications` 的提交，走独立页面
        available: true,
      },
    ],
  },
  {
    key: 'hr',
    title: '人事类',
    entries: [
      {
        type: 'leave',
        name: '请假',
        description: '请假申请与审批',
        icon: CalendarOutlined,
        // 请假是 V1 第一个接入真实接口的类型（表单 + 我的申请 + 待我处理）
        available: true,
      },
      {
        type: 'overtime',
        name: '加班',
        description: '加班申请与审批',
        icon: ClockCircleOutlined,
        // 已接通 `/api/v1/staff-applications/overtime` 的提交，走独立页面
        available: true,
      },
      {
        type: 'regularization',
        name: '转正',
        description: '试用期转正申请',
        icon: CheckCircleOutlined,
        // 已接通 `/api/v1/staff-applications/regularization` 的提交，走独立页面
        available: true,
      },
      {
        type: 'resignation',
        name: '离职',
        description: '离职申请与办理',
        icon: LogoutOutlined,
        // 已接通 `/api/v1/staff-applications/resignation` 的提交，走独立页面
        available: true,
      },
    ],
  },
]

/** 全部入口的扁平清单，供按 `type` 查表使用 */
export const applyEntries: ApplyEntry[] = applyGroups.flatMap((group) => group.entries)

/** 白名单以外的类型统一显示这个名称，不要猜一个业务名出来 */
export const APPLY_UNKNOWN_NAME = '未知申请类型'

/**
 * 按路由参数查业务。
 *
 * 参数类型放宽到 `string | string[] | null | undefined`，是为了直接接收
 * `route.params.type`（vue-router 的 params 值可能是数组）。
 * 不在白名单中时返回 `undefined`，由调用方展示「未知申请类型」，不抛错。
 */
export function findApplyType(type: string | string[] | null | undefined): ApplyEntry | undefined {
  const key = Array.isArray(type) ? type[0] : type
  if (!key) return undefined
  return applyEntries.find((entry) => entry.type === key)
}
