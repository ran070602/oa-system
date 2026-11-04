# 用 Apifox 在本机验证两级审批

最终应看到同一个实例从 E002 的部门审批转给 E001 的上级审批，随后状态变为 ENDED。请求只使用模拟工号。数据库凭据留在后端进程环境中，Apifox 无需任何数据库密码。

## 启动独立环境

MySQL 须已存在专用库 oa_flowable_test，本次已创建。首次部署前应确认该库为空或仅有本验证的数据。后端拒绝其他 JDBC 地址。不要给本机测试服务设置公网代理、隧道或转发。

在 backend 目录的 PowerShell 中执行。密码使用隐藏输入，只用于此终端会话。

```powershell
$env:FLOWABLE_TEST_DB_URL = 'jdbc:mysql://127.0.0.1:3306/oa_flowable_test'
$env:FLOWABLE_TEST_DB_USERNAME = Read-Host 'Local MySQL username'
$env:FLOWABLE_TEST_DB_PASSWORD = [Net.NetworkCredential]::new('', (Read-Host 'Local MySQL password' -AsSecureString)).Password
mvn verify
java -jar target/oa-backend-0.1.0-SNAPSHOT.jar --spring.profiles.active=flowable-test
```

看到 Started OaApplication 后，在本机打开 [健康检查](http://127.0.0.1:8080/actuator/health)、[OpenAPI JSON](http://127.0.0.1:8080/v3/api-docs) 和 [Swagger UI](http://127.0.0.1:8080/swagger-ui/index.html)。结束后用 Ctrl+C 停止，关闭终端以释放环境变量。

## 建立 Apifox 环境并导入

1. 打开 Apifox 桌面客户端，新建本地调试项目。在环境管理中新建环境「OA 本机 Flowable」，把服务前置 URL 设为 `http://127.0.0.1:8080`。添加环境变量 `base_url`，本地值填同一地址，保存并选中这个环境。
2. 在项目的「导入数据」选择 OpenAPI / Swagger、通过 URL 导入，输入 `http://127.0.0.1:8080/v3/api-docs`。预览并确认导入「本机两级审批验证」下的四个操作。若导入工具无法访问回环地址，可在本机浏览器保存该 URL 的 JSON，再通过文件导入。
3. 打开接口的「运行」或「调试」页。使用导入的相对路径时由前置 URL 拼接；手动创建请求时可直接写 `{{base_url}}/api/dev/flowable/...`。发送前查看最终 URL，确保主机和端口只出现一次，使用本地发送，不使用云端运行或 Mock 服务。
4. POST 选择 Body → JSON，粘贴下列对象，确认 Content-Type 为 application/json。GET 在 Params 面板填查询参数或在 Path 面板填路径参数，无需 Body。点击「发送」后查看响应区的 HTTP 状态、Body → JSON 和 Headers 中的 X-Trace-Id。下列成功调用均应为 HTTP 200、code 为 OK。

## 完成一次串行审批

以下路径均以 `/api/dev/flowable` 开头。复制 ID 时保留完整字符串，不带引号；每次启动都会创建新实例。

1. **发起**。POST `/process-instances`，Body 如下。把响应中的 `data.processInstanceId` 记为 P。
   ```json
   {"businessKey":"LEAVE-DEMO-001","applicantId":"E003","firstApproverId":"E002","secondApproverId":"E001"}
   ```
2. **找一级任务**。GET `/tasks?assignee=E002`。在 `data` 数组找到 `processInstanceId=P` 的行，节点应为 departmentApproval，记录 `taskId` 为 T1。此时查询 E001 待办不应出现 P。
3. **完成一级**。POST `/tasks/{taskId}/complete`，把路径参数替换为 T1，发送下列 Body。返回的实例 ID 仍为 P。
   ```json
   {"operatorId":"E002","comment":"一级审批通过"}
   ```
4. **找二级任务**。GET `/tasks?assignee=E001`，在 P 对应行看到 superiorApproval，复制新 taskId 为 T2。再次查询 E002 已找不到 P。
5. **完成二级**。POST `/tasks/{taskId}/complete`，使用 T2，Body 如下。
   ```json
   {"operatorId":"E001","comment":"二级审批通过"}
   ```
6. **核对终态**。GET `/process-instances/{processInstanceId}`，使用 P。核对 businessKey、status=ENDED、activeTasks=[]，historyTasks 包含 departmentApproval 和 superiorApproval，两项均有 endTime。也可在步骤 2 和 4 间查询同一路径，此时 status=RUNNING，activeTasks 中仅有当时的办理人。

## 排查

| 现象 | 检查方式 |
|---|---|
| 连接被拒绝、端口占用 | 先在浏览器访问健康检查，检查启动日志和 8080 占用；确认 Apifox 选择本机环境 |
| 导入失败或接口 404 | 查看实际启用的 flowable-test Profile 和本机 OpenAPI JSON，重新导入。已完成的任务不可再次提交 |
| 400 / 415 | 检查必填字段、路径参数、查询参数及 JSON 格式和 Content-Type |
| 403 | operatorId 必须与该活动任务实际 assignee 相同。这里只模拟身份，不接入员工登录 |
| 待办为空或多于一项 | 办理人区分不同阶段，多次启动会生成不同实例；始终按 P 筛选并重新获取当前 taskId |
| 启动时 JDBC 或建表失败 | 检查三个专用变量、精确 JDBC 地址、本机 MySQL 服务及测试库权限。需要管理员授权时停止，不改用 oa_demo |
| 500 | 记录响应 traceId，在本机日志定位同一请求，核对引擎部署和数据库错误后再重试 |

自动化回滚验证与六处断点见 [本地验收与断点](flowable-smoke-test.md)。
