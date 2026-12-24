# 通用审批操作和费用报销验证记录

2026-11-24。本批后端已实现并通过以下验证；不代表前端联调、独立审查或生产验收完成。

- 已实现独立 transfer、add-sign、return-previous 接口；原 complete 仅同意/驳回。费用报销提交、查询、办理、撤回已接入公共能力。契约见 ../api/approval-operations-implementation.md。
- 最终常规 `mvn -B -ntp verify`：163项，157通过、6跳过、0失败、0错误，完整打包 BUILD SUCCESS。跳过项为未启用的 AuthHttpDatabaseTest（5）和 AuthSessionDatabaseTest（1），不能计为通过。
- 最终显式 `mvn -B -ntp -Dtest=LeaveDatabaseIT,TravelDatabaseIT,TravelExpenseDatabaseIT,StaffApplicationDatabaseIT test`：42项通过、0失败、0错误、0跳过，BUILD SUCCESS。分为请假10、人事与扩展操作22、出差5、差旅报销5。默认verify不自动执行这些IT。
- 新增验证覆盖：前加签返回新任务、后加签安排不代表同意、转办后回退到实际审批人、普通员工加签任务权限、扩展接口HTTP鉴权、加签驳回、竞争加签仅成功一次、失败时审计与引擎共同回滚、无效目标及首节点回退不改数据、费用报销财务复核/并发幂等/HTTP查询与撤回。
- 开发过程发现Flowable指派后使用旧实体重命名导致乐观锁冲突，已改为重新查询任务后保存，最终回归通过。此前37项测试因缺少旧请假测试密码出现6项错误；使用用户提供手册注入测试进程后，最终42项已重跑通过。
- 仅在 oa_auth_test 执行22、25、26新增表迁移。原数据保留；测试创建的可识别模拟记录保留。没有操作生产库、没有替换8080进程、没有修改前端。

## 环境与边界

- 测试在backend目录、JDK25.0.2执行，编译目标21；数据库仅为127.0.0.1:3306/oa_auth_test。
- 启用变量：OA_STAFF_IT=1、OA_LEAVE_IT=1、OA_AUTH_IT_USERNAME、OA_AUTH_IT_PASSWORD；旧请假测试另需 OA_LEAVE_IT_EMP_PASSWORD、OA_LEAVE_IT_MANAGER_PASSWORD、OA_LEAVE_IT_DIRECTOR_PASSWORD、OA_LEAVE_IT_HQ_PASSWORD。凭据仅从本机手册注入进程，结束后清除，不写源码与报告。Mockito使用本机已有mockito-core 5.17.0的javaagent。
- HTTP测试使用真实Spring Security、控制器、MySQL与Flowable；不是浏览器测试。候选与已办已改为数据库分页，没有加载全部人员/已办再截取。
- 根AGENTS仍写“加签、转办和回退尚未实现”，与本批代码不一致；该文件已有其他会话改动，本批未覆盖，由文档负责人同步。
- 尚未执行：独立DSH审查、前端真实浏览器验收、JDK21运行验收、生产迁移演练及大数据量性能压测。各业务已接入共用适配，但未逐业务穷举所有操作组合。
- 当前公共操作适配既有一级/二级串行节点firstApproval/secondApproval；未来新增多级、并行流程需扩展并验证节点解析，不能直接套用。
- 已新增接口与人工验收步骤见 [实现契约](../api/approval-operations-implementation.md)。本地提交不代表审查或用户验收完成；不推送、不合并，其他会话改动不混入提交。
