# JDK 21 运行环境与兼容性验收报告

| 项目 | 值 |
|---|---|
| 验收日期 | 2026-11-04（16:01–16:22，Asia/Shanghai） |
| 项目 | `D:\workspace\oa-system`（后端 `backend`） |
| 分支 | `feature/flowable-integration`（检查基线 `c626684`，与 `origin` 同步，未操作 `main`） |
| 验收 JDK | Eclipse Temurin 21.0.13+9 LTS |
| 保留 JDK | Oracle JDK 25.0.2（未被覆盖、未卸载、未改永久环境变量） |
| 最终结论 | 功能验收全部通过；JDK 安装路径偏离用户指定目录，见 [遗留问题](#十四遗留问题) |

> **历史记录（2026-11-04）**：本文是当日在 JDK 21 下的验收快照，分支、提交、用例数量、
> 数据库表清单与占位数据均为当时状态，结论与日期按原样保留。此后代码已变化：
> `backend/src/test/java` 下的测试类已由当时的 3 个增至 **22 个**（2026-11-22 按
> `git ls-files backend/src/test/java` 统计的已提交文件数；同日早先统计为 21 个，提交
> `0460c80` 新增 `ApprovalRoutingDatabaseIT` 后为 22；工作区另有未提交的 `modules/expense/`
> 测试文件不计入）。
> `FlowableSandboxIT` 之外还增加了 `LeaveDatabaseIT`、`TravelDatabaseIT`、`TravelExpenseDatabaseIT`、
> `ApprovalRoutingDatabaseIT`、`AuthHttpDatabaseTest`、`AuthSessionDatabaseTest`、`LocalDocumentationTest`、
> `ContactDirectoryControllerTest`、`CollaborationDatabaseIT`、`ImDatabaseIT`、
> `PersonalCenterDatabaseIT` 等；当前测试清单以 `backend/src/test/java` 与
> `backend/pom.xml` 为准（`backend/pom.xml` 至今仍未配置 Failsafe，`*IT` 依旧不由默认生命周期执行）。
> 另：后端包名已由 `com.oa` 重命名为 `com.yuma.oa`（提交 `4e7cfb2`），本文下方日志、用例名与
> `com.oa.*` 字样均为当时的输出，不代表当前包名。
>
> **2026-11-24 数量复核**：按 `git ls-files backend/src/test/java` 统计，已提交测试类现为 **24 个**
> （其中 `*IT` 9 个）。相对上文「22 个」，增量为提交 `ff95bd8` 新增的 `StaffApplicationDatabaseIT`、
> `StaffApplicationRequestTest`；工作区另有未提交的 `modules/expense/` 测试文件与已跟踪测试类的
> 未提交扩展，不计入。本文所有 JDK 21 验收结论、命令与日期仍为 2026-11-04 当次快照，未重新执行，
> 数量变化不影响其结论成立范围。
>
> **2026-11-28 数量复核（提交 `c663781`，按已提交 HEAD `86b2b80`）**：按
> `git -c core.quotepath=false ls-files backend/src/test/java` 统计，已提交测试类现为 **25 个**
> （其中 `*IT` 9 个，与上条一致）。相对上条「24 个」，增量为提交 `c663781` 新增的
> `ExpenseRequestTest`（`backend/src/test/java/com/yuma/oa/modules/expense/domain/ExpenseRequestTest.java`，
> 纯单元测试，随默认 `mvn verify` 执行；`c663781` 另改写 `StaffApplicationDatabaseIT`／
> `TravelDatabaseIT`／`TravelExpenseDatabaseIT` 并新增费用报销与通用审批操作主代码，未新增测试类）。
> 说明：工作区中 8 个已跟踪测试类有**其他会话的未提交改动**并引入未跟踪的
> `backend/src/test/java/com/yuma/oa/testsupport/`（`IntegrationDatabase.java`、`IntegrationDatabaseTest.java`），
> 均**不计入**这 25 个；`backend/pom.xml` 仍未配置 Failsafe，`*IT` 依旧不由默认生命周期执行。
> 本文 JDK 21 验收结论、命令与日期按原样保留，未重新执行；本批通用审批操作与费用报销的
> **未执行** JDK 21 验证，见 [通用审批操作和费用报销验证记录](approval-operations-progress.md) 的「尚未执行」一节。

## 结论总览

标记含义：**实际通过** = 本次实际执行并取得证据；**实际失败** = 实际执行且失败；**未执行** = 本次未运行；**待人工确认** = 无法由项目文件判定，需人工在界面确认。

| 验收项 | 结论 | 关键证据 |
|---|---|---|
| JDK 21 安装 | **实际通过**（路径偏离） | Temurin 21.0.13+9，SHA256 与官方一致，含 javac/jmods |
| JDK 25 保留 | **实际通过** | 默认 `java -version` 仍为 25.0.2；机器级 `JAVA_HOME` 仍为 `D:\develop\jdk` |
| Maven 使用 JDK 21 | **实际通过** | `mvn -version` → Java version 21.0.13, vendor Eclipse Adoptium |
| Maven clean verify | **实际通过** | BUILD SUCCESS，编译 `release 21`，测试 5/0/0/0 |
| 自动化测试 | **实际通过** | 5 + 2 = 7 项，失败 0、错误 0、跳过 0 |
| Flowable 集成测试 | **实际通过** | 显式执行 `FlowableSandboxIT`，2/0/0/0 |
| 事务回滚 | **实际通过** | 探针表 0 行；原一级任务仍在，二级任务不存在 |
| Spring Boot 启动 | **实际通过** | Java 21.0.13 + `flowable-test`，Tomcat 8080，无 ERROR |
| HTTP 两级审批 | **实际通过** | ENDED / 活动 0 / 历史 2；错误办理人 403；未知任务 404 |
| 数据库隔离 | **实际通过** | `oa_demo` 13 张表三次快照完全一致；测试仅落在 `oa_flowable_test` |
| IDEA 配置 | **待人工确认** | 项目级 Project SDK=`25`、Language Level=`JDK_21`；Maven Runner/Importer JRE 为 IDE 全局设置，无法从项目文件读取 |

---

## 一、JDK 21 下载来源

仅使用 Eclipse Adoptium 官方渠道，未使用任何第三方下载站。

| 项目 | 值 |
|---|---|
| 官方发布页 | https://adoptium.net/temurin/releases/ |
| 官方资产查询 API | `https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jdk&os=windows&vendor=eclipse` |
| 下载文件 | `OpenJDK21U-jdk_x64_windows_hotspot_21.0.13_9.zip` |
| 下载地址 | `https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.13%2B9/OpenJDK21U-jdk_x64_windows_hotspot_21.0.13_9.zip` |
| Release 标签 | `jdk-21.0.13+9` |
| 文件大小 | 205,421,281 字节（与官方 API 报告一致） |
| 官方 SHA256 | `a4dbaa05fca4bd89d84584e58c459bd732efebb1722af80ab13c6516832004f9` |
| 实测 SHA256 | `a4dbaa05fca4bd89d84584e58c459bd732efebb1722af80ab13c6516832004f9` |
| 校验结论 | **一致，校验通过** |

说明：官方 `.sha256.txt` 侧载文件在本次网络环境下抓取失败，校验值改用 Adoptium 官方 API 返回的 `package.checksum` 字段，属官方来源。选用了 ZIP 发行包（用户优先要求）。

## 二、JDK 21 安装路径

| 项目 | 值 |
|---|---|
| 用户指定路径 | `D:\develop\jdk-21` |
| 本次实际路径 | `D:\_jdk21_staging\extract\jdk-21.0.13+9` |
| 偏离原因 | `D:\develop` 目录 ACL 仅授予 `Everyone` 读+执行，写权限仅 `SYSTEM` 与 `BUILTIN\Administrators`；本次会话进程为非管理员用户，创建子目录被拒（`UnauthorizedAccessException`），`icacls D:\develop /grant` 亦被拒（exit 5，Access is denied）。用户三次确认已以管理员执行创建命令，但复查该目录始终不存在。 |

为不阻塞验收，JDK 21 解压并验证于暂存路径。**该 JDK 与放入 `D:\develop\jdk-21` 的完全是同一份产物**（同一 ZIP、同一 SHA256），因此后续全部编译、测试、启动、HTTP 验收结论对指定路径同样成立。补齐路径只需一条管理员命令，见 [遗留问题](#十四遗留问题)。

## 三、JDK 21 实际版本

取自 `release` 文件与可执行文件实测：

```
IMPLEMENTOR="Eclipse Adoptium"
JAVA_VERSION="21.0.13"
JAVA_RUNTIME_VERSION="21.0.13+9-LTS"
OS_NAME="Windows"
OS_ARCH="x86_64"
```

```
java  : openjdk version "21.0.13" 2026-10-20 LTS
        OpenJDK Runtime Environment Temurin-21.0.13+9 (build 21.0.13+9-LTS)
        OpenJDK 64-Bit Server VM Temurin-21.0.13+9 (build 21.0.13+9-LTS, mixed mode, sharing)
javac : javac 21.0.13
```

**完整 JDK（非仅 JRE）核验**：

| 路径 | 存在 |
|---|---|
| `bin\java.exe` | 是 |
| `bin\javac.exe` | 是 |
| `bin\jar.exe` | 是 |
| `bin\jlink.exe` | 是 |
| `jmods\java.base.jmod` | 是 |
| `lib\modules` | 是 |
| `include\jni.h` | 是 |
| `release` | 是 |

## 四、Maven 使用的 Java 版本

仅在验收进程内临时设置 `JAVA_HOME` 与 `PATH`，未修改 Windows 系统级/用户级永久变量。

```
Apache Maven 3.9.4 (dfbb324ad4a7c8fb0bf182e6d91b0ae20e3d2dd9)
Maven home: D:\develop\apache-maven-3.9.4
Java version: 21.0.13, vendor: Eclipse Adoptium, runtime: D:\_jdk21_staging\extract\jdk-21.0.13+9
OS name: "windows 11", version: "10.0", arch: "amd64", family: "windows"
```

Maven 原本报告 `Java version: 25.0.2, vendor: Oracle Corporation, runtime: D:\develop\jdk`；隔离后已切换为 21.0.13，无需再排查 Maven 启动配置。

**环境隔离与 JDK 25 保留核验**：

| 检查 | 结果 |
|---|---|
| 机器级 `JAVA_HOME` | `D:\develop\jdk`（未修改） |
| 用户级 `JAVA_HOME` | 空（未新增） |
| 默认 shell `java -version` | `java version "25.0.2" 2026-01-20 LTS`（JDK 25 未受影响） |
| 验收命令 | 每条命令在独立进程内注入 JDK 21，进程结束即失效 |

## 五、Maven 构建结果

工作目录 `D:\workspace\oa-system\backend`。

### 运行 A：`mvn -B clean verify`（JDK 21）

```
[INFO] Compiling 20 source files with javac [debug parameters release 21] to target\classes
[INFO] Compiling 3 source files with javac [debug parameters release 21] to target\test-classes
[INFO] Tests run: 5, Failures: 0, Errors: 0, Skipped: 0
[INFO] BUILD SUCCESS
[INFO] Total time:  52.499 s
```

### 运行 B：`mvn -B "-Dtest=FlowableSandboxIT" verify`（JDK 21）

```
[INFO] Running com.oa.modules.approval.infrastructure.flowable.FlowableSandboxIT
[INFO] Tests run: 2, Failures: 0, Errors: 0, Skipped: 0, Time elapsed: 12.75 s
[INFO] BUILD SUCCESS
[INFO] Total time:  24.584 s
```

| 检查项 | 结果 |
|---|---|
| 模块/工程编译 | 成功（1 个模块 `oa-backend`），`release 21` 目标生效 |
| 单元测试 | 通过：`AuditFieldHandlerTest` 1 项、`FoundationTest` 4 项 |
| 集成测试实际执行 | 见下节，**必须显式指定** |
| 失败 / 错误 | 0 / 0 |
| 依赖冲突 | 无阻断性冲突。`dependency:tree` 与 `dependency:tree -Dverbose` 均 BUILD SUCCESS；verbose 共 442 行，281 处为 Spring Boot 父 POM 的版本管理与重复节点省略（Maven 正常仲裁），无 `ERROR`、无无法解析项 |

### 关于 FlowableSandboxIT 是否被 Maven 实际执行（重要）

**默认 `mvn clean verify` 不会执行 `FlowableSandboxIT`。** 证据：

- 运行 A 仅统计到 5 项测试，日志中**没有** `Running ... FlowableSandboxIT`；
- `backend/pom.xml` 未配置 Failsafe Plugin，仅有默认 Surefire（3.5.6）；
- Surefire 默认 includes 为 `*Test`、`Test*`、`*Tests`、`*TestCase`，`*IT` 结尾的类被排除。

因此本次按项目既有测试文档（`docs/testing/flowable-smoke-test.md`）的命令显式执行，运行 B 确认集成测试真实运行（2 项，日志出现类名）。**不能仅凭运行 A 的 BUILD SUCCESS 认定 Flowable 集成测试已运行。**

## 六、自动化测试结果

| 测试类 | 执行命令 | 通过 | 失败 | 错误 | 跳过 | 耗时 |
|---|---|---|---|---|---|---|
| `com.oa.AuditFieldHandlerTest` | 运行 A | 1 | 0 | 0 | 0 | 0.493 s |
| `com.oa.FoundationTest` | 运行 A | 4 | 0 | 0 | 0 | 12.97 s |
| `com.oa...flowable.FlowableSandboxIT` | 运行 B | 2 | 0 | 0 | 0 | 12.75 s |
| **合计** | | **7** | **0** | **0** | **0** | |

测试总数 7 项，与项目既有记录一致。日志中 `Starting FoundationTest using Java 21.0.13` 直接证明测试 JVM 为 JDK 21。

## 七、Flowable 集成测试结果

`FlowableSandboxIT` 在 JDK 21 下实际执行并通过，逐项对应关系：

| 要求 | 覆盖方式 | 结果 |
|---|---|---|
| 1. BPMN 正常部署 | 查询最新流程定义，断言 `deploymentId` 非空 | 通过 |
| 2. 流程实例正常启动 | 按 key 启动并校验 `businessKey` | 通过 |
| 3. E002 获得一级审批任务 | 断言节点 `departmentApproval`、办理人 `E002` | 通过 |
| 4. E002 完成审批 | `tasks.complete`，断言该 taskId 计数归零 | 通过 |
| 5. E001 获得二级审批任务 | 断言节点 `superiorApproval`、办理人 `E001` | 通过 |
| 6. E001 完成审批 | `tasks.complete`，断言无活动任务 | 通过 |
| 7. 流程状态为 ENDED | 已结束历史实例计数为 1 | 通过 |
| 8. 历史包含两条已完成任务 | 已结束历史任务计数为 2 | 通过 |
| 9. 错误办理人无法完成任务 | 由 HTTP 层验证（见第十节），结果为 403 | 通过（见第十节） |
| 10. OA 写入与流程推进一起回滚 | 见下节 | 通过 |

Flowable 7.2.0 自动配置在 JDK 21 下正常加载，集成测试与 HTTP 验收期间无兼容性告警、无异常。

## 八、事务回滚结果

`jdbcWriteAndFlowableTaskRollbackTogether` 实际执行并通过，回滚细节：

- 断言 DataSource 与 `JdbcTemplate` 一致、引擎事务管理器与 Spring `PlatformTransactionManager` 为同一对象；
- 断言 `SELECT DATABASE()` = `oa_flowable_test`（确认未连到业务库）；
- 在同一事务内：写入探针行 → 完成一级任务 → 断言已推进到二级 → 抛出 `IllegalStateException`；
- 回滚后断言：**探针记录不存在**、**原一级任务仍在**（taskId 不变、节点仍为 `departmentApproval`）、**二级任务不存在**。

数据库侧独立佐证（`flowable_tx_probe` 为集成测试显式创建）：

| 快照时刻 | `flowable_tx_probe` 行数 |
|---|---|
| 16:16:32（基线，测试前） | 0 |
| 16:18:11（集成测试后） | **0** |
| 16:20:58（HTTP 验收后） | **0** |

探针表始终为 0 行，证明事务回滚真实生效，而非 JDK 25 下的旧报告结论。

## 九、Spring Boot 启动结果

以 JDK 21 启动实际构建出的可执行 JAR：

```
java -jar target\oa-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=flowable-test
```

日志证据：

```
Starting OaApplication v0.1.0-SNAPSHOT using Java 21.0.13 with PID 39596
The following 1 profile is active: "flowable-test"
Tomcat started on port 8080 (http) with context path '/'
Started OaApplication in 16.72 seconds
```

| 端点 | 结果 |
|---|---|
| `GET /actuator/health` | HTTP 200，`{"status":"UP"}` |
| `GET /v3/api-docs` | HTTP 200，4,777 字节，OpenAPI 3.1.0，共 5 条路径（服务信息接口 + 4 个 Flowable 调试接口） |
| `GET /swagger-ui/index.html` | HTTP 200，734 字节 |

| 检查 | 结果 |
|---|---|
| 仅监听 127.0.0.1 | 通过。`netstat` 显示 `TCP 127.0.0.1:8080 LISTENING`，未绑定 `0.0.0.0` |
| 启动无错误 | 通过。启动日志无 `ERROR`、无异常；仅有 1 条既有 `WARN`（`No MyBatis mapper was found in '[com.oa]' package`，属工程尚未添加 mapper 的正常提示，与 JDK 21 无关） |
| BPMN 随启动部署 | 日志 `Deploying resources [class path resource [flowable-test/two-level-approval.bpmn20.xml]]`，确认流程定义在 JDK 21 下正常部署 |
| 关闭 | 进程结束、端口释放（PID 39596 已停止，8080 无 LISTENING）。关闭方式为进程终止，未观察到优雅停机日志 |

**调试 API 仅在 `flowable-test` Profile 下生效**——用同一 JAR、不激活该 Profile 在 8081 端口启动对照实例（数据库同样指向 `oa_flowable_test`）：

| 端点 | `flowable-test` | 无 Profile |
|---|---|---|
| `GET /actuator/health` | 200 UP | 200 UP |
| `GET /api/dev/flowable/tasks?assignee=E002` | 200，返回任务 | **404** |
| `GET /v3/api-docs` | 200 | **404** |
| `GET /swagger-ui/index.html` | 200 | **404** |

与代码一致：`FlowableDebugController` 标注 `@Profile("flowable-test")`，`FlowableProfileFilter` 在非该 Profile 下关闭全部 `org.flowable.*` 自动配置。对照实例随后正常停止。

## 十、HTTP 两级审批结果

全部 ID 取自真实接口响应，未手工构造。

**启动**

```
POST /api/dev/flowable/process-instances
{"businessKey":"JDK21-VERIFY-001","applicantId":"E003","firstApproverId":"E002","secondApproverId":"E001"}
→ code=OK  processInstanceId=7f81560c-d828-11f1-b387-40c2bacfc81c
```

**一级审批（E002）**

```
GET  /api/dev/flowable/tasks?assignee=E002
→ 该实例任务数 1，taskId=7f861104-d828-11f1-b387-40c2bacfc81c
   node=departmentApproval  assignee=E002

POST /api/dev/flowable/tasks/7f861104-…/complete
{"operatorId":"E002","comment":"一级审批通过"}
→ code=OK；随后 E002 在该实例剩余任务数 = 0
```

**二级审批（E001）**

```
GET  /api/dev/flowable/tasks?assignee=E001
→ 该实例任务数 1，taskId=7fabe88a-d828-11f1-b387-40c2bacfc81c
   node=superiorApproval  assignee=E001（taskId 与一级不同）

POST /api/dev/flowable/tasks/7fabe88a-…/complete
{"operatorId":"E001","comment":"二级审批通过"}
→ code=OK
```

**最终状态**

```
GET /api/dev/flowable/process-instances/7f81560c-d828-11f1-b387-40c2bacfc81c
  businessKey = JDK21-VERIFY-001
  status      = ENDED
  activeTasks = 0
  historyTasks= 2
    [1] departmentApproval  assignee=E002  endTime=2026-11-04T08:19:47.730+00:00
    [2] superiorApproval    assignee=E001  endTime=2026-11-04T08:19:47.896+00:00
```

| 最终要求 | 实际 | 结论 |
|---|---|---|
| 流程状态 ENDED | `ENDED` | 通过 |
| 活动任务数量 0 | 0 | 通过 |
| 历史任务数量 2 | 2（均有结束时间） | 通过 |
| 错误办理人不能操作任务 | 见下 | 通过 |

**错误办理人与异常路径**

- 新建实例 `JDK21-VERIFY-002`（`7fe2fe20-d828-11f1-b387-40c2bacfc81c`，一级任务 `7fe34c48-…`，办理人 E002）；
- 以 E001 提交该任务 → **HTTP 403**；其后实例仍为 `RUNNING`、活动任务 1、办理人仍为 E002，**证明拒绝操作无副作用**；
- 不存在的 taskId 提交 → **HTTP 404**；
- 该负数用例实例随后按正常链路推进至 `ENDED`（历史 2 条），避免遗留脏数据。

测试完成后服务已正常关闭。

## 十一、数据库隔离情况

| 项目 | 值 |
|---|---|
| 测试库 | `oa_flowable_test` @ `127.0.0.1:3306` |
| 业务库 | `oa_demo`（本次**从未连接、从未修改**） |
| URL 强校验 | `SandboxConfiguration` 要求 `FLOWABLE_TEST_DB_URL` 必须等于 `jdbc:mysql://127.0.0.1:3306/oa_flowable_test`，否则启动直接抛异常 |
| 运行期自证 | 集成测试断言 `SELECT DATABASE()` = `oa_flowable_test` |
| MySQL 版本 | 8.0.45 |

**`oa_demo` 三次快照逐表行数完全一致（13 张原始业务表，未新增/未删除）**：

| 表 | 16:16:32 | 16:18:11 | 16:20:58 |
|---|---|---|---|
| oa_approval_history | 0 | 0 | 0 |
| oa_approval_instance | 0 | 0 | 0 |
| oa_approval_task | 0 | 0 | 0 |
| oa_leave_application | 0 | 0 | 0 |
| org_department | 3 | 3 | 3 |
| org_employee | 4 | 4 | 4 |
| org_position | 2 | 2 | 2 |
| sys_notification | 0 | 0 | 0 |
| sys_permission | 3 | 3 | 3 |
| sys_role | 2 | 2 | 2 |
| sys_role_permission | 3 | 3 | 3 |
| sys_user | 4 | 4 | 4 |
| sys_user_role | 6 | 6 | 6 |

`oa_flowable_test` 仅按预期增长（流程实例 7→9→11、历史任务 12→16→20 等），`flowable_tx_probe` 保持 0 行。

**遵守的操作约束**：未执行 `DROP DATABASE`、未清库、未删除既有数据、未重跑原始初始化 SQL、未修改 13 张原始业务表。`oa_demo` 未出现在任何连接串中。对 `oa_flowable_test` 只做正常 Flowable 测试与探针写入。

**环境变量状态（如实报告）**：`FLOWABLE_TEST_DB_URL` / `FLOWABLE_TEST_DB_USERNAME` / `FLOWABLE_TEST_DB_PASSWORD` 在本机进程环境与用户级环境变量（`HKCU\Environment`）中**均未设置**（已向用户请求配置，用户确认已用 `setx` 设置，但复查注册表仍为空）。本次运行从项目内**已被 `.gitignore` 忽略**的 IDEA 运行配置 `.idea/runConfigurations/OA_Flowable.xml` 读取本机测试库凭据，仅在单个验收进程内注入。全程未回显、未打印、未写入任何文件，未提交到 Git。数据库 URL 与该配置一致。

## 十二、IDEA 配置建议

项目文件实际读取结果：

| 项目 | 当前值 | 建议值 |
|---|---|---|
| Project SDK | `25`（`.idea/misc.xml` 中 `project-jdk-name="25"`） | **JDK 21**（Temurin 21.0.13） |
| Language Level | `JDK_21`（`languageLevel="JDK_21"`） | 21（已正确，无需改动） |
| Maven Runner JRE | 项目文件中无显式覆盖（默认跟随 Project SDK） | **JDK 21** |
| Maven Importer JDK | 项目文件中无显式覆盖 | **JDK 21** |

**待人工确认**：Maven Runner 与 Importer 的 JRE 若被设为 IDE 全局值，不会写入项目 `.idea` 文件，本次无法读取界面实际生效值。请在 IDEA 中手动确认：

1. `File → Project Structure → Project`：SDK 选 JDK 21，Language level 选 21；
2. `Settings → Build, Execution, Deployment → Build Tools → Maven → Runner`：JRE 选 JDK 21（或 Project SDK，前提是 Project SDK 已改为 21）；
3. `Settings → Build Tools → Maven → Importing`：JDK for importer 选 JDK 21。

本次未修改任何含个人路径的 IDEA 配置文件，也未将个人绝对路径提交到 Git（`.idea/` 与 `*.iml` 均已被 `.gitignore` 忽略）。另请注意 `.idea/runConfigurations/OA_Flowable.xml` 中含明文本机测试库口令，虽已被忽略，仍建议改用环境变量注入。

## 十三、验收环境与命令记录

```powershell
# 进程内隔离（不改永久变量）
$env:JAVA_HOME = '<JDK21 路径>'
$env:PATH      = "$env:JAVA_HOME\bin;$env:PATH"
java -version; javac -version; mvn -version

# 构建与测试（backend 目录）
mvn -B clean verify
mvn -B "-Dtest=FlowableSandboxIT" verify

# 启动（flowable-test Profile，仅回环）
java -jar target\oa-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=flowable-test
```

## 十四、遗留问题

1. **JDK 21 安装路径未落到 `D:\develop\jdk-21`（需用户执行一条管理员命令）**。`D:\develop` 对普通用户只读。请以**管理员身份**运行 PowerShell：
   ```powershell
   New-Item -ItemType Directory -Force -Path D:\develop\jdk-21 | Out-Null
   icacls D:\develop\jdk-21 /grant "$($env:USERNAME):(OI)(CI)F"
   ```
   随后将 `D:\_jdk21_staging\extract\jdk-21.0.13+9` 的内容移动到 `D:\develop\jdk-21` 即可。该 JDK 与本次验收所用完全同源（同一 ZIP、同一 SHA256），**移动不影响本文任何验收结论**。
2. **`FLOWABLE_TEST_DB_*` 三个环境变量在 OS 层仍未设置**。本次依赖项目内被忽略的 IDEA 运行配置读取凭据。请在本地安全配置为环境变量，避免依赖含明文口令的 IDE 配置文件。
3. **IDEA 的 Maven Runner / Importer JRE 待人工确认**（IDE 全局设置，无法从项目文件读取）。Project SDK 需由 25 改为 21。
4. **集成测试未被默认生命周期执行**。`mvn clean verify` 不运行 `FlowableSandboxIT`，日常构建会漏掉集成回归。建议后续引入 Maven Failsafe Plugin（`*IT` 绑定 `integration-test`/`verify`），或固定使用项目文档中的显式命令。
5. `oa_flowable_test` 中保留了本次验收产生的流程实例与历史（含 `JDK21-VERIFY-001`、`JDK21-VERIFY-002` 及 `flowable_tx_probe` 空表），按"不清库、不删数据"约束未做清理。

---

**报告说明**：本文全部结论均来自 2026-11-04 在 JDK 21 下的实际执行证据；JDK 25 时代的旧测试报告未作为本次任何结论的依据。未执行、待人工确认的项目已在总览表与正文明示，无推断性通过。
