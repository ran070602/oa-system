# OA System 文档入口

本目录是 OA System 项目文档的统一入口。文档随代码版本管理；评审稿、历史记录和已实现功能应区分阅读，不能把设计提案当成已验收功能。下表按产品与业务规则、接口、架构、前端、测试与验收、协作六类列出本目录全部文档。

## 产品与业务规则

| 文档 | 内容 |
| --- | --- |
| [OA 产品设计总纲](production/OA-产品设计总纲.md) | 产品定位、范围、已确认决定与变更记录 |
| [OA 系统开发进度](production/OA-系统开发进度.md) | 按代码整理的各模块已有能力与当前边界（活文档） |
| [请假审批 V1 业务规则](production/请假审批V1业务规则.md) | 负责人已确认的请假规则；接口实现见 [请假接口实现](api/leave-v1-implementation.md) |
| [请假 V1 已确认规则补充](production/leave-v1-rules-addendum.md) | 两级负责人为同一人时的去重，以及无有效负责人时的安全拒绝 |
| [出差与差旅报销业务规则草案](production/出差与差旅报销业务规则草案.md) | 已确认的出差与报销规则及待决事项；草案性质，验收状态以实际记录为准 |
| [七类业务审批规则（2026-11）](production/approval-routing-rules-2026-11.md) | 负责人确认的七类业务审批路径；优先于旧文档的「请假 72 小时分级」与「差旅报销单级」口径 |
| [请假审批 V1 协作任务草案](production/请假审批V1协作任务草案.md) | 历史工作稿：当时的分工、准备批次与风险记录，不代表当前状态 |
| [请假审批 V1 接口对齐草案](production/请假审批V1接口对齐草案.md) | 历史工作稿：接口字段与错误码提案的追溯稿，已被评审稿与实现取代 |

## 接口

| 文档 | 内容 |
| --- | --- |
| [请假审批 V1 接口契约](api/请假审批V1接口契约.md) | 集中评审稿：字段、状态与错误码提案，不是当前实现 |
| [请假审批 V1 接口实现](api/leave-v1-implementation.md) | 当前请假接口的权限、错误码、时间口径与自动化/联调验证记录 |
| [出差与差旅报销开发说明](api/travel-v1-implementation.md) | 出差接口与差旅报销草稿、附件、提交审批的实现说明 |
| [差旅报销一次提交](api/travel-expense-direct-submission.md) | 用 multipart 一次请求同时提交报销单与附件；原 JSON 草稿入口保留 |
| [加班、转正、离职申请接口 V1](api/staff-applications-v1.md) | 三类员工申请的字段、业务规则、审批路径与错误码 |
| [登录与组织接口 v1](api/auth-organization-v1.md) | 登录、刷新、退出与组织接口约定（JWT、Cookie、CSRF） |
| [个人中心 V1 接口](api/personal-center-v1.md) | 本人资料查询与修改密码（`/api/v1/auth/profile`、`/api/v1/auth/password`） |
| [组织通讯录接口 V1](api/organization-contacts-v1.md) | 部门树、在职员工列表与员工详情接口 |
| [任务协同接口 V1](api/work-collaboration-v1.md) | 工作日报与协作任务的接口、权限、状态流转与迁移脚本 |
| [通知中心接口 V1](api/notification-center-v1.md) | 站内通知列表、未读数与已读标记；复用 `sys_notification` |
| [即时通讯接口 V1](api/im-v1.md) | 员工单聊会话、消息、已读位置与两分钟内撤回 |
| [全局搜索接口 V1](api/global-search-v1.md) | 需登录的跨模块搜索（员工、协作任务、日程、通知）；前端顶栏输入即搜、结果页按类型深链 |
| [审批任务扩展接口契约 V1](api/审批任务扩展接口契约.md) | 转办、前加签、后加签、回退的契约；已实现，见 [通用审批扩展与费用报销实现](api/approval-operations-implementation.md) |
| [七类审批路径接入说明（2026-11）](api/approval-routing-rules-2026-11.md) | 统一审批人解析入口、七类类型、受影响端点与 422 错误码 |
| [通用审批扩展与费用报销实现](api/approval-operations-implementation.md) | 转办、前/后加签、回退的独立操作端点，以及费用报销接口 |

## 架构

| 文档 | 内容 |
| --- | --- |
| [系统架构 v1](architecture/architecture-v1.md) | 总体架构、模块边界与决策记录 |
| [Flowable 审批集成设计](architecture/flowable-integration.md) | 审批集成的设计评审，未确认内容不能当成已实现能力 |
| [审批 V2 自研引擎提案](architecture/approval-v2.md) | 历史参考：自研任务状态机方案已撤回，不代表当前方案 |

## 前端

| 文档 | 内容 |
| --- | --- |
| [Ant Design Vue 使用手册](frontend/ant-design-vue.md) | 前端组件、主题与开发约定 |
| [Ant Design Vue 接入验证报告](frontend/ant-design-vue-verification.md) | 组件库接入的独立验证记录 |
| [V1 页面与外壳验证报告](frontend/ui-v1-verification.md) | 五个一级页面与应用外壳重做的独立验证记录 |
| [请假审批 V1 前端盘点](frontend/leave-approval-v1-inventory.md) | 契约确认前的前端现状盘点与接口字段需求，不是实现 |

## 测试与验收

| 文档 | 内容 |
| --- | --- |
| [认证运行与安全复查](testing/auth-runtime-review.md) | 本地真实模式、认证环境与运行说明 |
| [Flowable 自动化回归](testing/flowable-smoke-test.md) | `FlowableSandboxIT` 的显式运行入口与隔离库要求 |
| [七类审批规则验证记录（2026-11）](testing/approval-routing-2026-11.md) | 独立临时实例上的审批路由、隔离与可重复执行验证结果 |
| [加班、转正、离职后端验证记录](testing/staff-applications-v1.md) | 三类申请的实际 verify 结果、隔离库执行与办理失败用例 |
| [通用审批扩展与费用报销进度](testing/approval-operations-progress.md) | 转办 / 加签 / 回退与费用报销的验证进度记录 |
| [JDK 21 验收报告](testing/jdk21-verification.md) | JDK 21 运行环境与兼容性验收记录 |
| [认证联调（已停用）](testing/apifox-auth-organization.md) | 旧认证联调入口，已由认证运行与安全复查取代 |
| [从登录请求到当前员工（历史）](testing/employee-login.md) | 已停用的 Session 方案与旧接口记录，不要执行其中命令 |

## 协作

| 文档 | 内容 |
| --- | --- |
| [前后端协作与验收规范](development/前后端协作与验收规范.md) | 分工、工作流程与交付验收约定 |

数据库脚本和历史设计说明位于仓库根目录的 [`database/`](../database/README.md)；仓库启动与产品入口见 [根 README](../README.md)。本索引列出 `docs/` 下的全部文档；来自其他工作区或会话、尚未核对的文档不收录。未经核实的历史环境命令不要直接用于当前系统。

文档不得包含真实密码、令牌、数据库凭据或真实员工数据。接口或数据库变更应在相同批次更新对应说明。
