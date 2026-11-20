/**
 * OA 设计令牌与主题统一出口。
 *
 * 业务页面统一从这里引用：
 *   import { oaTheme, oaTableDefaults, oaFormDefaults, approvalStatusOf } from '../../theme'
 *
 * 主题对象由 `OaThemeProvider` 在应用根部注入，页面不要再自行包裹 ConfigProvider，
 * 也不要在 `.vue` 文件里重复定义同一套颜色 / 圆角 / 间距。
 */
export * from './tokens'
export * from './approval-status'
export * from './work-status'
export { applyThemeCssVariables, themeCssVariables } from './css-variables'
