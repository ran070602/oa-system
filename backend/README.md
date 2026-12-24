# OA 后端

单进程模块化单体，基础端点包括服务信息、健康检查和本地 OpenAPI。业务模块边界、认证规划及数据库提案见 [架构文档](../docs/architecture/architecture-v1.md)。

## 已实现端点

类级映射见 `backend/src/main/java/com/yuma/oa/...` 下各 `*Controller.java`。除 `/api/v1/info`、`/actuator/health`、认证入口、接口文档路径（`SecurityConfig.java:103-108`）和 IM WebSocket 握手 `/api/v1/im/ws`（`SecurityConfig.java:106`，连接后凭首帧 Access Token 认证）外均需 Bearer；`/api/dev/flowable/**` 仅 `flowable-test` Profile 存在，属技术验证接口。

Profile 边界：请假、出差、差旅报销、加班/转正/离职人事申请的控制器为 `@Profile("!test & !auth-only & !flowable-test")`（`StaffApplicationController.java:18`），`auth-only` 下不存在；费用报销（`ExpenseController.java:18`）与通用审批扩展（`ApprovalOperationsController.java:13`）同为该 Profile；任务协同、通知、搜索为 `!test & !flowable-test`，即时通讯为 `!flowable-test`。

审批人解析：请假、出差、差旅报销、费用报销、加班、转正、离职七类已有业务入口统一调用 `ApproverDirectory.resolveApprovers(申请人, 审批类型)`（`ApproverDirectory.java:6-13`，实现 `OrganizationApproverDirectory.java:30-63`；人事三类见 `StaffApplicationService.java:44,64`，类型映射见 `StaffApplicationType.java:8-10`；费用报销见 `ExpenseService.java:56`），不再按时长分级、也不再固定单级（加班为固定一级，转正/离职为直属负责人 → HR，`OrganizationApproverDirectory.java:48,51-60`）；差旅报销与费用报销为**两级**：直属负责人 → 财务复核（FIN 部门负责人，`OrganizationApproverDirectory.java:50,65-77`）。七类路径见 [七类审批路径后端接入说明](../docs/api/approval-routing-rules-2026-11.md)，业务口径见 [七类业务审批规则](../docs/production/approval-routing-rules-2026-11.md)。财务复核候选顺序由 `oa.approval.routing.finance-alternate-employee-nos` 配置（默认 `E013`、`E014`，`ApprovalRoutingProperties.java:11-13`，可用环境变量 `OA_APPROVAL_ROUTING_FINANCE_ALTERNATE_EMPLOYEE_NOS` 覆盖）；演示库财务复核人权限脚本为 `database/23_approval_finance_reviewers.sql`（只针对 `oa_auth_test`，可重复执行）。

| 路径 | 权限 | 说明 |
|---|---|---|
| `GET /api/v1/info` | 匿名 | 服务信息（`ServiceInfoController.java:12`） |
| `/api/v1/auth/login` `refresh` `logout` `me` | 登录/刷新/退出匿名，`me` 需 Bearer | 认证与会话（`EmployeeLoginController.java:41,47,54,77`） |
| `GET /api/v1/auth/profile`、`POST /api/v1/auth/password` | Bearer | 本人资料与修改密码（`EmployeeLoginController.java:87,94`），口径见 [个人中心 V1 接口](../docs/api/personal-center-v1.md) |
| `GET /api/v1/departments/tree` | Bearer | 部门树（`OrganizationController.java:33`） |
| `GET /api/v1/employees` `/{id}` | Bearer + `organization.manage` | 员工列表与详情（`OrganizationController.java:67,85`） |
| `GET /api/v1/contacts` `/{id}` | Bearer | 在职员工通讯录（`ContactDirectoryController.java:25,39`） |
| `POST /api/v1/leave-applications` `/preview` | Bearer + `leave.submit` | 请假提交与预览（`LeaveApplicationController.java:39-40,48-49`，`@PreAuthorize` 为全限定写法） |
| `GET /api/v1/leave-applications` `/{id}`、`POST /{id}/withdraw` | Bearer，`withdraw` 需 `leave.withdraw` | 本人申请、详情、撤回（`LeaveQueryController.java:30,50,67`） |
| `GET /api/v1/approval-tasks`、`POST /api/v1/approval-tasks/{taskId}/complete` | Bearer。`scope=done` 仅需 Bearer；`scope=todo` 与办理改由**服务层**判定：普通业务任务等效需 `leave.decide`，另放行本人被分配的前/后加签任务 | 待办/已办与办理（`LeaveQueryController.java:39,59`；`requireTodoAccess` 调用在 `:46`，权限判定见 `ApprovalOperations.java:128-134,148-162`）。自 `c663781` 起这两个端点不再有 `@PreAuthorize` |
| `/api/v1/business-trips`（`POST`、`GET`、`/todo`、`/{id}`、`/done`、`/tasks/{taskId}/complete`、`/{id}/withdraw`） | Bearer；提交 `leave.submit`、撤回 `leave.withdraw` 由 `@PreAuthorize` 判定（`BusinessTripController.java:30,73`）；`/todo` 与办理同 `approval-tasks`（服务层判定，`BusinessTripController.java:45`、`:63-69`） | 出差（`BusinessTripController.java:29-78`） |
| `/api/v1/travel-expenses`（同上形态；`POST` 另有 `multipart/form-data` 一次提交单据与附件的入口） | Bearer；两个提交入口均 `leave.submit`（`TravelExpenseController.java:45,51`）、撤回 `leave.withdraw`（`:97`）；`/todo` 与办理为服务层判定（`:69`、`:87-93`） | 差旅报销审批（`TravelExpenseController.java:44-102`），口径见 [差旅报销一次提交接口](../docs/api/travel-expense-direct-submission.md) 与 [出差与差旅报销开发说明](../docs/api/travel-v1-implementation.md) |
| `/api/v1/travel-expense-drafts`、`/{draftId}/attachments`、`/attachments/{id}` | Bearer；创建与上传需 `leave.submit` | 报销草稿与附件（`TravelExpenseDraftController.java:32-58`） |
| `/api/v1/staff-applications/{type}`（`POST`、`POST /preview`、`GET`、`/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw`），`type` 取 `overtime`、`regularization`、`resignation` | Bearer；提交与预览 `leave.submit`（`:29,34`）、撤回 `leave.withdraw`（`:70`）；`/todo`（`:47`）与办理（`:63-67`）为服务层判定（`c663781` 起不再用 `@PreAuthorize`） | 加班/转正/离职申请与审批（端点映射 `StaffApplicationController.java:28,33,38,43,50,55,61,69`），口径见 [加班、转正、离职申请后端 V1](../docs/api/staff-applications-v1.md) |
| `/api/v1/expense-applications`（`POST`、`POST /preview`、`GET`、`/todo`、`/done`、`/{id}`、`/tasks/{taskId}/complete`、`/{id}/withdraw`） | Bearer；提交与预览 `leave.submit`（`ExpenseController.java:25,27`）、撤回 `leave.withdraw`（`:45`）；本人列表/待办/已办/详情仅需 Bearer，待办与办理由服务层判定（`:32`、`:41-43`） | 费用报销（`ExpenseController.java:17`），口径见 [通用审批扩展与费用报销实现](../docs/api/approval-operations-implementation.md) |
| `/api/v1/approval-operations/{businessType}/tasks/{taskId}`（`GET /candidates`、`POST /transfer`、`POST /add-sign`、`POST /return-previous`） | Bearer；无 `@PreAuthorize`，服务层要求调用者是该任务当前实际办理人（`ApprovalOperations.java:148-162`） | 转办、前/后加签、回退；`businessType` 取 `leave`、`business-trip`、`travel-expense`、`expense`、`overtime`、`regularization`、`resignation`（`ApprovalBusiness.java:8-14`、`ApprovalOperationsController.java:14,22,27,31,35`），口径见 [通用审批扩展与费用报销实现](../docs/api/approval-operations-implementation.md) |
| `/api/v1/daily-reports`（`GET`、`GET /{id}`、`POST`、`PUT /{id}`、`POST /{id}/submit`）、`/api/v1/work-tasks`（`GET`、`GET /{id}`、`POST`、`POST /{id}/status`） | Bearer | 工作日报与协作任务（`CollaborationController.java:36-83`），口径见 [任务协同后端 V1](../docs/api/work-collaboration-v1.md) |
| `GET /api/v1/my-todos`、`/api/v1/schedules`（`GET`、`GET /task-deadlines`、`GET /{id}`、`POST`、`PUT /{id}`、`POST /{id}/cancel`） | Bearer；`my-todos` 的审批范围需 `leave.decide` | 我的待办与个人日程（`PersonalWorkController.java:36-78`），口径见 [任务协同后端 V1](../docs/api/work-collaboration-v1.md) |
| `/api/v1/im/conversations`（`GET`、`POST /direct`、`GET`/`POST /{id}/messages`、`POST /{id}/read`）、`GET /api/v1/im/unread`、`POST /api/v1/im/messages/{id}/recall` | Bearer | 即时通讯单聊（`ImController.java:23-63`），口径见 [即时通讯 V1](../docs/api/im-v1.md) |
| `GET /api/v1/im/ws` | 匿名握手 | WebSocket 变更提示，Origin 须等于 `oa.auth.web-origin`，连接后用首帧 Access Token 认证（`ImSocketConfiguration.java:44,48-49,84-102`） |
| `/api/v1/notifications`（`GET`、`GET /unread-count`、`POST /{id}/read`、`POST /read-all`） | Bearer | 通知中心（`NotificationController.java:21,28,33,39`），口径见 [通知中心 V1](../docs/api/notification-center-v1.md) |
| `GET /api/v1/search` | Bearer | 全局搜索（`GlobalSearchController.java:18`；后端接口自 `a031402` 起可用，Web 顶栏入口自 `cc1f2d8` 起接入），口径见 [全局搜索 V1](../docs/api/global-search-v1.md) |
| `/api/dev/flowable/**` | 仅 `flowable-test`，匿名 | 两级审批技术验证（`FlowableDebugController.java:27`） |

人事三类申请的迁移脚本为 `database/24_staff_applications.sql`（只新建 `oa_staff_application`、`oa_staff_application_event`，不改员工档案、账号或既有业务数据；依赖 `org_employee`，DDL 隐式提交、不可盲目重跑），流程定义为 `backend/src/main/resources/approval-processes/staff-application-v1.bpmn20.xml`（process id `oaStaffApplicationV1`，节点 `firstApproval`／`secondApproval`，见 `staff-application-v1.bpmn20.xml:3,6,10`）。费用报销的迁移脚本为 `database/22_expense_application.sql`（`oa_expense_application`）、`database/25_approval_operations.sql`（`oa_approval_operation_event`，通用操作审计，含 `business_type`／`action`／`task_kind`／`target_employee_id`）和 `database/26_expense_application_event.sql`（`oa_expense_application_event`）；流程定义为 `backend/src/main/resources/approval-processes/expense-v1.bpmn20.xml`（process id `oaExpenseV1`，节点 `firstApproval`／`secondApproval`，`secondApproval` 由网关条件 `${secondApprover != null}` 控制，见 `expense-v1.bpmn20.xml:3,6,8-10`）。已提交的迁移为 01–26；费用报销（EXPENSE）的业务入口自 `c663781` 起实现，不再是缺口。

审批详情的 `allowedActions` 自 `c663781` 起在 `APPROVE`／`REJECT` 之外增加 `TRANSFER`、`ADD_SIGN_BEFORE`、`ADD_SIGN_AFTER`、`RETURN_PREVIOUS`（`ApprovalOperations.java:167-174`）；前三个只在业务任务上出现，`RETURN_PREVIOUS` 只在存在上一级业务节点的第二节点出现（`ApprovalOperations.java:175-179`）。历史与已办事件新增可空字段 `targetEmployeeId`、`targetEmployeeName`、`taskKind`（`BUSINESS`／`ADD_SIGN_BEFORE`／`ADD_SIGN_AFTER`），转办、加签安排与回退保留独立动作语义，不记为同意（`ApprovalOperationStore.java:19-21,55-67,82-91`）。

## 构建与测试

在本目录使用 Maven 3.9.4 运行 `mvn verify`。Java 编译目标为 21，本机可用 JDK 25 构建。默认命令包含费用报销的字段用例 `ExpenseRequestTest`（金额与类型规范化、金额边界、`expenseType`／`requestId` 校验，`ExpenseRequestTest.java:16,24,32`）。认证数据库用例在未设置 `OA_AUTH_IT=1` 时跳过；请假 `LeaveDatabaseIT`、出差 `TravelDatabaseIT`、差旅报销 `TravelExpenseDatabaseIT`、审批路径 `ApprovalRoutingDatabaseIT`（均需 `OA_LEAVE_IT=1`；`ApprovalRoutingDatabaseIT` 另读取 `OA_LEAVE_IT_EMP_PASSWORD` 并以 `-Doa.it.mysql.port` 指定端口，库固定为 `oa_auth_test`，见 `ApprovalRoutingDatabaseIT.java:28,47,137,141`）和 Flowable 沙箱 `FlowableSandboxIT`（`flowable-test` Profile，需 `FLOWABLE_TEST_DB_URL=jdbc:mysql://127.0.0.1:3306/oa_flowable_test` 及 `FLOWABLE_TEST_DB_USERNAME`、`FLOWABLE_TEST_DB_PASSWORD`）不由默认命令执行，须分别显式启用并指定隔离库；个人中心 `PersonalCenterDatabaseIT` 同样默认不执行，需 `OA_PERSONAL_CENTER_IT=1`、`OA_PERSONAL_CENTER_IT_USERNAME`、`OA_PERSONAL_CENTER_IT_PASSWORD`，且只允许连接 `127.0.0.1:33358/oa_personal_center_test`（见 [个人中心 V1 接口](../docs/api/personal-center-v1.md)）；任务协同 `CollaborationDatabaseIT` 需 `OA_COLLAB_IT=1`、`OA_COLLAB_IT_USERNAME`、`OA_COLLAB_IT_PASSWORD`，只允许连接 `127.0.0.1:33360/oa_collaboration_test`（见 [任务协同后端 V1](../docs/api/work-collaboration-v1.md)）；即时通讯 `ImDatabaseIT` 需 `OA_IM_IT=1` 与 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`，使用 `oa_auth_test`，端口可用 `-Doa.it.mysql.port` 覆盖（默认 3306，见 [即时通讯 V1](../docs/api/im-v1.md)）；加班/转正/离职与费用报销的 `StaffApplicationDatabaseIT` 需 `OA_STAFF_IT=1`（`StaffApplicationDatabaseIT.java:40`）与 `OA_AUTH_IT_USERNAME`、`OA_AUTH_IT_PASSWORD`，库固定 `jdbc:mysql://127.0.0.1:3306/oa_auth_test` 并在用例内断言库名（`StaffApplicationDatabaseIT.java:188-189,200`，见 [加班、转正、离职申请后端 V1](../docs/api/staff-applications-v1.md)）；自 `c663781` 起该 IT 还覆盖转办/前加签/后加签/回退、费用报销幂等与路由、以及失败回滚（`StaffApplicationDatabaseIT.java:58,73,85,99,115,126`，需隔离库已执行 22、25、26）。构建和测试不会执行仓库内初始化 SQL。

## 本地启动

统一使用隔离库 `oa_auth_test`、后端 8080 和前端 `http://localhost:5173`。按[数据库指南](../database/README.md)准备当前版本的 OA 表、测试账号和 Flowable 7.2.0 表。密码与密钥通过隐藏输入传入当前进程，服务只监听回环地址。前端操作见 [联调说明](../docs/testing/auth-runtime-review.md)。

```powershell
$env:DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_auth_test'
$env:DB_USERNAME = Read-Host 'Local MySQL username'
$env:DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local MySQL password' -AsSecureString)).Password
$env:AUTH_JWT_SECRET = [Net.NetworkCredential]::new('', (Read-Host 'Base64 signing key' -AsSecureString)).Password
$env:OA_AUTH_WEB_ORIGIN = 'http://localhost:5173'
$env:OA_AUTH_COOKIE_SECURE = 'false'
$env:OA_ATTACHMENT_DIR = Join-Path $env:LOCALAPPDATA 'OA-System/test-attachments'
try {
    mvn -B -ntp '-DskipTests' '-Dspring-boot.run.profiles=local' '-Dspring-boot.run.arguments=--server.port=8080' spring-boot:run
} finally {
    Remove-Item Env:DB_PASSWORD,Env:AUTH_JWT_SECRET -ErrorAction SilentlyContinue
}
```

| 本地地址 | 预期结果 |
|---|---|
| http://127.0.0.1:8080/actuator/health | status 和 components.db.status 均为 UP |
| http://127.0.0.1:8080/api/v1/info | 统一成功响应，traceId 与 X-Trace-Id 相同 |
| http://127.0.0.1:8080/v3/api-docs | OpenAPI JSON 包含服务信息路由 |
| http://127.0.0.1:8080/swagger-ui/index.html | 交互式接口文档 |
| http://127.0.0.1:8080/doc.html | SpringDoc-Plus 接口文档（仅 local） |

基础配置强制 spring.sql.init.mode=never。默认关闭接口文档，local 开启文档并展示健康组件；SpringDoc-Plus 仅在 local 放行文档路径，不持久化令牌。测试专用资源排除数据源自动配置。业务账号密码、令牌和员工数据不进入配置文件。测试和构建均不执行仓库内 SQL。

使用 SpringDoc-Plus 调试登录时，选择 `/api/v1/auth/login`，在请求头添加 `X-OA-CSRF: 1`，填写测试账号并发送。登录成功后将响应的 `data.accessToken` 填入文档界面的 Bearer 鉴权配置；选择 sessionStorage 才能在应用并刷新后保留。令牌过期后，可用同一浏览器调用 `/api/v1/auth/refresh`（同样带 `X-OA-CSRF: 1`），并将新令牌填入配置。此功能仅允许本地文档来源 `http://127.0.0.1:8080`，使用 HTTP 时须设置上述 `OA_AUTH_COOKIE_SECURE=false`。
