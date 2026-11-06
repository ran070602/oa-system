# Flowable 自动化回归

此文件保留技术验证的自动化测试入口；日常联调使用统一的 `local,leave` 后端，不再单独启动模拟操作人的调试服务。

`FlowableSandboxIT` 保留两级流程和同事务回滚验证，不由默认 `mvn verify` 执行。需要显式指定独立的本机 `oa_flowable_test` 和测试账号环境变量 `FLOWABLE_TEST_DB_URL`、`FLOWABLE_TEST_DB_USERNAME`、`FLOWABLE_TEST_DB_PASSWORD` 后，在 `backend` 执行：

```powershell
mvn -B -ntp '-Dtest=FlowableSandboxIT' test
```

测试会写入隔离测试库中的流程实例与历史，并在需要时创建事务探针表；不会清空数据库。确认库地址和测试数据归属后再执行。正式业务的请假验证另见 [接口说明](../api/leave-v1-implementation.md)。
