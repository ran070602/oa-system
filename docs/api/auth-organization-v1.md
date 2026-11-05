# 登录与组织接口 v1

服务使用 Java 21、Spring Boot 3.5、MySQL 8。正式接口读取 oa_demo。JWT 为 HS256 签名，30 分钟有效，密钥来自 AUTH_JWT_SECRET。服务不创建登录会话。除登录、健康及本地文档外，/api/v1 请求均要求 Bearer Token。每次访问重新查询账号启用和员工在职状态，并从数据库现查角色权限。错误沿用 ApiResponse，401 为身份无效，403 为无权限，404 为资源不存在，400 为参数错误。服务默认监听 127.0.0.1。

| 方法与路径 | 身份 | 主要字段 |
|---|---|---|
| POST /api/v1/auth/login | 公开 | JSON loginName、password。返回 accessToken、tokenType=Bearer、expiresIn=1800 |
| GET /api/v1/auth/me | 已登录 | 返回 userId、employeeId、employeeNo、name、departmentCode、departmentName、positionName、roles、permissions |
| GET /api/v1/departments/tree | 已登录 | 返回 id、deptCode、name、parentId、managerEmployeeNo、managerName、children 的树 |
| GET /api/v1/employees | organization.manage | page 从 1 开始、size 1–100、departmentCode、search。返回 page、size、total、records |
| GET /api/v1/employees/{id} | organization.manage | 管理员可见员工编号、姓名、部门、岗位和在职状态。无密码摘要和联系方式 |

四位原员工保留。新增后部门人数为 HQ 2（E001、E005）、TECH 5（E002、E003、E006～E008）、HR 3（E009～E011）、FIN 3（E012～E014）、NEW 2（E004、E015）。NEW 无负责人。全部部门直属 HQ。E001、E002、E009、E012 为相应部门负责人。员工、岗位、负责人、RBAC 三类关系各自存储。E001 明确授予 SYSTEM_ADMIN 及 organization.manage；E002、E009、E012 有 APPROVER；15 人都有 EMPLOYEE。审批任务仍需核对引擎实际 assignee，APPROVER 不自动授予全部任务办理权。

迁移脚本 [04_seed_15_employees.sql](../../database/04_seed_15_employees.sql) 可在新旧四人演示库上运行，按固定编号补齐，运行两次不会新增第二份员工或账号。已有 13 表不增列，性别和电话为可选字段，本批不存储。运行时必须在目标 schema 连接中执行并启用遇错停止。初始化程序仅把本机随机密码的 BCrypt 摘要写入演示账号，不自动运行。

Flowable 调试接口保持 flowable-test Profile 及回环地址隔离；其 operatorId 是技术验证模拟字段，与此处 JWT 员工身份无关。真实请假业务另行接入。
