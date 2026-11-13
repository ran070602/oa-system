# OA System 文档入口

本目录是 OA System 项目文档的统一入口。文档随代码版本管理；评审稿、历史记录和已实现功能应区分阅读，不能把设计提案当成已验收功能。

| 分类 | 内容 |
| --- | --- |
| [产品设计](production/OA-产品设计总纲.md) | 产品定位、范围和确认记录 |
| [请假业务规则](production/请假审批V1业务规则.md) | 已确认的请假业务规则；后续变更需同步记录 |
| [接口契约评审稿](api/请假审批V1接口契约.md) | 前后端接口字段、状态及错误码提案，以版本状态为准 |
| [系统架构](architecture/architecture-v1.md) | 总体架构与模块边界 |
| [Flowable 设计评审](architecture/flowable-integration.md) | 审批集成的历史设计评审，未确认内容不能当成已实现能力 |
| [开发协作](development/前后端协作与验收规范.md) | 协作流程与验收约定 |
| [前端开发规范](frontend/ant-design-vue.md) | 前端组件、主题与开发约定 |
| [认证与启动](testing/auth-runtime-review.md) | 本地真实模式、认证环境及运行说明 |
| [请假接口实现](api/leave-v1-implementation.md) | 当前后端接口、测试与迁移说明 |
| [出差与差旅报销实现](api/travel-v1-implementation.md) | 出差接口、报销草稿附件、迁移和验证边界 |
| [测试资料](testing/) | 测试方法、历史验证和操作说明 |

数据库脚本和历史设计说明位于仓库根目录的 [`database/`](../database/README.md)。前后端独立工作区中的文档需经核对和合并后才会出现在本目录；未经核实的历史环境命令不要直接用于当前系统。

文档不得包含真实密码、令牌、数据库凭据或真实员工数据。接口或数据库变更应在相同批次更新对应说明。
