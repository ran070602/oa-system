# 个人中心 V1 接口

两个端点均使用 `Authorization: Bearer <accessToken>`，服务端从会话获取当前员工身份。响应沿用 `ApiResponse`。现有 `GET /api/v1/auth/me` 继续提供登录态所需的角色和权限。

## 查看本人资料

`GET /api/v1/auth/profile` 无请求参数。HTTP 200 示例（模拟数据）：

```json
{
  "code": "OK",
  "message": "成功",
  "data": {
    "employeeNo": "E003",
    "name": "示例员工",
    "phone": null,
    "email": null,
    "departmentCode": "TECH",
    "departmentName": "技术部",
    "positionName": "职员",
    "directManagerEmployeeNo": "E002",
    "directManagerName": "示例负责人",
    "hireDate": "2025-01-02"
  },
  "traceId": "示例追踪号"
}
```

联系方式和岗位可以为空。入职日期是 `YYYY-MM-DD` 日历日期，未维护时为 `null`。直属负责人按员工的显式汇报关系查询。未配置或负责人已离职时，负责人姓名和工号均为 `null`。联系方式来自通讯录使用的同一份员工资料，本批只提供读取。

## 修改本人密码

`POST /api/v1/auth/password`，`Content-Type: application/json`。发送 `currentPassword`、`newPassword` 和 `confirmPassword` 三个字符串；使用本机测试账号的实际密码输入。此接口只接受 Bearer 认证。

三项必填。新密码须与确认值一致、与原密码不同，至少 15 个 Unicode 字符，UTF-8 编码最多 72 字节。原密码同样受现有 BCrypt 的 72 字节限制。现有密码的登录规则保持兼容。

成功响应为 HTTP 200，`code=OK`，`data=null`。数据库在同一事务中更新密码摘要、撤销该账号的全部会话。当前响应同时清除 Refresh Cookie。客户端应丢弃保存的 Access Token，并提示重新登录。其他设备的旧 Access Token 和 Refresh Token 也将失效。

| HTTP / code | 含义 |
| --- | --- |
| 400 / `INVALID_ARGUMENT` | 缺少字段、两次新密码不一致、使用原密码或不符合长度要求 |
| 401 / `UNAUTHENTICATED` | 未登录、凭证失效或账号已不可用 |
| 403 / `FORBIDDEN` | 当前密码错误 |
| 500 / `INTERNAL_ERROR` | 数据库或服务异常，修改事务失败 |

## 数据库与本地验收

在隔离库中按编号准备已有表后，检查 `org_employee` 尚无同名字段，再执行 [`18_employee_profile.sql`](../../database/18_employee_profile.sql) 一次。资料查询依赖 [`15_employee_contact.sql`](../../database/15_employee_contact.sql) 的 `phone` 和 `email`。18 仅增加可空字段和外键，无需补写历史数据。未维护的直属负责人不能用部门负责人或审批人代填。

用隔离帐号登录两次并保留两组凭证。先查询本人资料，再提交一次错误的原密码并核实两组凭证仍有效。使用正确原密码修改后，核实两组凭证访问资料和刷新均返回 401，原密码无法重新登录，新密码可以登录。不要将密码、Token 或 Cookie 存入共享请求示例。

常规构建使用 `mvn verify`。数据库回归测试只可连接独立的 `127.0.0.1:33358/oa_personal_center_test`，会写入合成账号、会话和用于模拟失败的触发器。准备一次性 MySQL 实例，限定在回环地址，使用该库执行 01（将临时副本中的目标库名改为 `oa_personal_center_test`）、05、06、15、18。通过进程环境设置 `OA_PERSONAL_CENTER_IT=1`、`OA_PERSONAL_CENTER_IT_USERNAME` 与 `OA_PERSONAL_CENTER_IT_PASSWORD`，再从 `backend` 显式运行 `mvn -B -ntp '-Dtest=PersonalCenterDatabaseIT' test`。
