# 组织通讯录接口 V1

所有接口需要 `Authorization: Bearer <accessToken>`，仅供已登录员工查看。统一返回 `ApiResponse`：`code`、`message`、`data`、`traceId`。

## 部门树

`GET /api/v1/departments/tree` 复用现有部门树接口，返回部门 ID、编码、名称、上级、负责人及 children。

## 在职员工列表

`GET /api/v1/contacts?page=1&size=20&departmentCode=TECH&search=E003`

`departmentCode` 和 `search` 可省略；省略部门表示全公司，指定部门仅包含直属员工。search 匹配姓名或工号；按员工 ID 升序分页，page 从 1 开始，size 默认为 20、最大 100。返回 `data` 为 `{ "page": 1, "size": 20, "total": 1, "records": [...] }`。

## 员工信息

`GET /api/v1/contacts/{id}`：返回指定在职员工。离职或不存在返回 404。列表和详情的员工字段均为 `id`、`employeeNo`、`name`、`departmentCode`、`departmentName`、`positionName`、`phone`、`email`；未填写的可选字段为 null，由前端显示“未填写”。不返回登录账号、密码或角色。

未登录返回 401，参数不合法返回 400。员工管理接口仍需管理权限，不受本接口影响。

部署前检查目标库是否已有同名字段，在备份及审核后按顺序执行 `database/15_employee_contact.sql` 一次；该脚本仅增加可空字段，不更改原员工数据，不自动运行，也不填写联系方式。数据库迁移由环境管理员执行。
