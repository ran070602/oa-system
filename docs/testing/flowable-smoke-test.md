# Flowable 本地验收与断点

主调试工具为 Apifox。数据库变量、启动命令、六步请求、预期响应和故障排查见 [Apifox 操作手册](apifox-flowable-test.md)。若使用 IDEA，打开 [备用 HTTP 文件](../../backend/flowable-smoke-test.http)，从上到下点击各请求左侧运行按钮，在文件顶部手动填入返回的实例和任务 ID。

## 自动化与断点

在 backend 下设置手册列出的三个变量后执行 `mvn "-Dtest=*Test,FlowableSandboxIT" verify`。日常 `mvn verify` 只跑不依赖数据库的测试。集成测试保留测试实例及结束历史，不清库。flowable_tx_probe 只在显式运行集成测试时创建，记录写入与任务推进在同一事务内验证。

| IDEA 断点位置 | 检查内容 |
|---|---|
| FlowableDebugController.start | 请求体四个字段，启动后返回的实例 ID |
| start 中 runtime.startProcessInstanceByKey | 定义 key、businessKey、三个流程变量，与部署的 BPMN 对照 |
| pending 中 tasks.createTaskQuery | assignee 及返回的任务标识；同一实例应至多一个活动任务 |
| complete 中 tasks.complete | 比较模拟 operatorId、任务 assignee、taskId；进入下一节点后 taskId 变化 |
| state 中 history.createHistoricProcessInstanceQuery 与 createHistoricTaskInstanceQuery | endTime、节点名称、办理人，终态应有两项完成历史 |
| FlowableSandboxIT.jdbcWriteAndFlowableTaskRollbackTogether | 比较 DataSource 与事务管理器对象；在抛异常前看到第二节点，在断言处看到原一级 taskId 且探针计数为 0 |

以 Debug 模式启动 OaApplication 或该 JUnit 方法，在控制器中单步进入引擎调用。HTTP 请求停在断点时，恢复运行后再观察响应。
