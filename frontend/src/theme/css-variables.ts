import { oaBrand, oaFont, oaLayout, oaNeutral, oaProcessBadge, oaRadius, oaSemantic, oaShell, oaSpacing, oaToneSurface } from './tokens'

/**
 * 设计令牌的 CSS 自定义属性镜像。
 *
 * 为什么需要这份镜像：`.vue` 的 `<style scoped>` 与全局样式表**无法 import TypeScript**，
 * 而 `frontend/AGENTS.md` 第 4 节要求「颜色 / 字号 / 圆角 / 间距只能来自 src/theme」。
 * 因此这里把令牌映射为 CSS 变量，样式表统一写 `var(--oa-*)`，值仍然只有 `tokens.ts` 一个来源。
 *
 * 用法：`main.ts` 在 `app.mount()` 之前调用一次 `applyThemeCssVariables()`。
 * 新增令牌时：先加到 `tokens.ts`，再在这里补一条映射（两边不一致就等于绕过了唯一来源）。
 */
export const themeCssVariables: Record<string, string> = {
  // 品牌与文字
  '--oa-primary': oaBrand.primary,
  '--oa-primary-hover': oaBrand.primaryHover,
  '--oa-primary-active': oaBrand.primaryActive,
  '--oa-primary-soft': oaBrand.primarySoft,
  '--oa-text-strong': oaNeutral.textStrong,
  '--oa-text': oaNeutral.text,
  '--oa-text-secondary': oaNeutral.textSecondary,
  '--oa-text-tertiary': oaNeutral.textTertiary,
  /** 铺在品牌主色上的文字 / 图标颜色 */
  '--oa-text-on-primary': oaBrand.onPrimary,
  // 背景与边框
  '--oa-bg-layout': oaNeutral.bgLayout,
  '--oa-bg-muted': oaNeutral.bgMuted,
  '--oa-bg-container': oaNeutral.bgContainer,
  '--oa-border': oaNeutral.border,
  '--oa-border-light': oaNeutral.borderLight,
  // 语义色（成功 / 警告 / 错误 / 信息）。页面的 <style> 里需要这些颜色时用这里的变量，
  // 不要写死十六进制，也不要用 Element Plus 的 --el-color-*。
  '--oa-semantic-success': oaSemantic.success,
  '--oa-semantic-warning': oaSemantic.warning,
  '--oa-semantic-error': oaSemantic.error,
  '--oa-semantic-info': oaSemantic.info,
  // 圆角与间距（刻度要映射完整，否则页面写了 var(--oa-space-md) 这类不存在的变量会静默失效）
  '--oa-radius-xs': `${oaRadius.xs}px`,
  '--oa-radius-sm': `${oaRadius.sm}px`,
  '--oa-radius': `${oaRadius.base}px`,
  '--oa-radius-lg': `${oaRadius.lg}px`,
  '--oa-space-xs': `${oaSpacing.xs}px`,
  '--oa-space-sm': `${oaSpacing.sm}px`,
  '--oa-space-md': `${oaSpacing.md}px`,
  '--oa-space': `${oaSpacing.base}px`,
  '--oa-space-lg': `${oaSpacing.lg}px`,
  '--oa-space-xl': `${oaSpacing.xl}px`,
  // 字号（规范第 4 节要求字号也来自 src/theme，页面不要写裸 px）
  '--oa-font-display': `${oaFont.sizeDisplay}px`,
  '--oa-font-card-title': `${oaFont.sizeCardTitle}px`,
  '--oa-font-body': `${oaFont.size}px`,
  '--oa-font-small': `${oaFont.sizeSmall}px`,
  '--oa-font-caption': `${oaFont.sizeCaption}px`,
  // 应用外壳
  '--oa-sider-width': `${oaLayout.siderWidth}px`,
  '--oa-header-height': `${oaLayout.headerHeight}px`,
  '--oa-content-gap': `${oaLayout.contentGap}px`,
  '--oa-sider-bg': oaShell.siderBg,
  '--oa-sider-logo-text': oaShell.siderLogoText,
  '--oa-sider-item-text': oaShell.siderItemText,
  '--oa-sider-item-text-hover': oaShell.siderItemTextHover,
  '--oa-sider-item-text-active': oaShell.siderItemTextActive,
  '--oa-sider-item-bg-hover': oaShell.siderItemBgHover,
  '--oa-sider-item-bg-active': oaShell.siderItemBgActive,
  '--oa-header-bg': oaShell.headerBg,
  '--oa-header-border': oaShell.headerBorder,
  '--oa-search-bg': oaShell.searchBg,
  '--oa-card-border': oaShell.cardBorder,
  '--oa-card-shadow': oaShell.cardShadow,
  '--oa-popup-shadow': oaShell.popupShadow,
  // 统计卡柔和底色
  '--oa-tone-blue': oaToneSurface.blue,
  '--oa-tone-green': oaToneSurface.green,
  '--oa-tone-purple': oaToneSurface.purple,
  '--oa-tone-green-icon': oaSemantic.success,
  '--oa-tone-purple-icon': oaToneSurface.purpleIcon,
  // 审批流程节点角标（见 tokens.ts 的 oaProcessBadge）
  '--oa-process-badge-size': `${oaProcessBadge.size}px`,
  '--oa-process-badge-icon': `${oaProcessBadge.iconSize}px`,
  '--oa-process-badge-offset': `${oaProcessBadge.offset}px`,
}

/** 把运行时令牌写入目标元素（默认 :root），供样式表使用。 */
export function applyThemeCssVariables(target: HTMLElement = document.documentElement) {
  for (const [name, value] of Object.entries(themeCssVariables)) {
    target.style.setProperty(name, value)
  }
}
