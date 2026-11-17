# 审批中心「左列表 + 右详情/流程」排版稿与真实页面截图

本目录是**设计排版稿 + 落地后真实页面截图**，不属于前端运行时代码：不被 Vite / `vue-tsc` / Vitest 引用，
不参与 `npm.cmd run build`。

## 文件

| 文件 | 说明 |
|---|---|
| `approval-center-mine.png` | 排版稿 ·「我的申请」（1896 × 1304） |
| `approval-center-done.png` | 排版稿 ·「我已审批」（1896 × 1304） |
| `real-approval-mine.png` | **落地后真实页面**截图 ·「我的申请」（接口用 Playwright 替身，与 e2e 同一套思路） |
| `real-approval-done.png` | **落地后真实页面**截图 ·「我已审批」 |
| `mine.html` / `done.html` / `mockup.css` | 排版稿源文件，浏览器直接打开即可看 |
| `capture-real-pages.cjs` | 抓真实页面截图的脚本（需已有 dev server） |
| `render-daemon.cjs` | 排版稿出图脚本（改 HTML/CSS 后自动重截） |
| `verify.ps1` + `verify.log` | 一次性验收脚本与**真实运行结果**：typecheck / vitest / vite build / Playwright e2e / 真实页面截图 |

## 排版要点

- 上：应用外壳（深色侧栏 + 白色顶栏）与页面头部沿用现网 `AppLayout` / `OaPageHero`；
- 中：`待我审批 / 我的申请 / 我已审批` 三个工作台页签 + 右上角「共 N 条 / 刷新」，唯一主按钮「+ 发起申请」在页面头部；
- 下：**左栏任务卡片列表 + 右栏申请详情与审批流程**；
  选中卡片用主题色描边 + 浅底，左栏负责「找单据」，右栏负责「看内容与流程」；
- 右栏字段沿用契约字段：申请编号、任务编号、假别、时长、开始时间、结束时间、申请人、部门、提交时间、
  申请状态、当前节点（我的申请/待我审批）或我的办理（我已审批）、事由、审批历史与审批意见；
- 状态文案与配色取 `src/theme/approval-status.ts` 的 `leaveV1StatusMeta`；
  动作文案取 `utils/leave.ts` 的 `historyActionLabel`（提交申请 / 同意 / 驳回 / 撤回）；
- 流程只渲染**有数据来源**的节点：`history`（已发生）+ `currentNode`（当前节点），
  不臆造未到达审批人；办结时显示独立结束条「流程已结束 · 最终状态」；
- 底栏操作只来自服务端 `allowedActions`（同意 / 驳回 / 撤回申请），没有契约依据的按钮一律不做。

## 落地位置

- 页面：`frontend/src/views/approval/ApprovalCenterView.vue`
- 组件：`LeaveTaskCard.vue`（卡片）、`LeaveDetailPane.vue`（详情 + 底栏）、`LeaveProcessTimeline.vue`（流程轨道）
- 文案常量：`frontend/src/utils/leave.ts` 的 `FLOW_ENDED_LABEL`
- 角标尺寸令牌：`frontend/src/theme/tokens.ts` 的 `oaProcessBadge` → `css-variables.ts` 的 `--oa-process-badge-*`

## 验收结果（`verify.log` 原文，2026-11-06）

```text
typecheck=0  vitest=0（97 tests passed）
build=0      e2e=0（36 tests passed）
capture=0    → real-approval-mine.png / real-approval-done.png
```

## 与排版稿的已知差异（合理适配，不是遗漏）

1. **没有筛选栏**（全部时间 / 全部状态）：后端没有对应查询参数，前端不做假筛选；
2. **没有评论 / 催办 / 复制单号 / 打印**等按钮：契约与现有接口里没有这些能力；
3. 左栏滚到底用浏览器滚动条 + 分页，排版稿里画的「渐隐 + 伪滚动条」不落地；
4. 排版稿的 loading / 异常 / 空态没有画，真实页面四态齐备（骨架屏 / a-result 重试 / a-empty / 403）；
5. 详情头部没有「请假审批」业务类型前缀（当前只有请假一类，加上会成为硬编码文案）；
6. 「审批流程」后面没有「共 N 个节点」：节点总数要由 `history` + `currentNode` 推断，
   契约没有这个字段，宁可不显示也不编一个数字；
7. 详情底部没有排版稿那条「撤回后果」说明条：现网文案只在撤回二次确认弹窗里出现，
   底栏保留一句更短的「流程结束前可以撤回申请」；
8. 「事由」实现为「请假事由」分段（与现网抽屉一致），排版稿是字段块；分割线为标题左对齐 + 右侧线条。

## 重新出图

```powershell
# 排版稿：1600 × 1101 CSS px，DPR 1.185 → 1896 × 1304
node design-mockups/render-daemon.cjs        # 需要 NODE_PATH 指向 frontend/node_modules

# 真实页面：先起 dev server，再截图
cd frontend; npm run dev -- --host 127.0.0.1 --port 5191 --strictPort
$env:CAPTURE_BASE = 'http://127.0.0.1:5191'; node design-mockups/capture-real-pages.cjs
```
