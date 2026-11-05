# 审批 V2 自研引擎提案 · 历史参考

> 自研任务状态机及以下迁移步骤已撤回。当前方案见 [Flowable 审批集成设计](flowable-integration.md)。

## V1 审查

oa_approval_instance 的 (business_type, business_id) 唯一键已隔离具体业务表，并限制一条业务记录只能启动一次。驳回重提可沿用新申请 ID。oa_approval_task.instance_id 同时是外键和唯一键，直接限制每个实例至多一项任务，连串行第二节点也无法插入。仅移除唯一性仍不足以支持多节点，因为任务缺节点、状态、完成时间和并发控制。现有 approver_id 是有价值的分配快照。

历史有实例、员工、动作、时间、意见和防更新/删除触发器，但没有任务与节点关联、流程版本和调用应用。当前依靠提交代码决定审批路线，库中无法重建启动时使用的配置。现有通知保留对实例的关联。

## 拟议逻辑表

以下均为设计字段。主键使用 BIGINT，时间精度 DATETIME(3)，外键限制删除。

| 表 | 核心字段及约束 |
|---|---|
| oa_flow_definition（新增） | id PK，flow_key UNIQUE，name。一个稳定流程标识可发布多个版本 |
| oa_flow_version（新增） | id PK，definition_id FK，version_no，state，published_at，UNIQUE(definition_id, version_no)。草稿可编辑，发布后的配置只读 |
| oa_flow_node（新增） | id PK，version_id FK，node_key，sequence_no，name，resolver_key，resolver_version，resolver_config JSON。版本内节点键和顺序分别唯一；首期串行，发布前校验顺序、策略与配置 |
| oa_flow_binding（新增） | business_type PK，active_version_id FK。发布事务原子更新路由，只允许绑定已发布版本。初期每种业务使用一个当前版本 |
| oa_approval_instance（扩展） | 保留业务唯一键。增加 version_id FK、applicant_employee_id FK、started_by_employee_id FK、caller_app_id（外部集成时关联注册应用）、revision、finished_at。实例与业务记录在一个事务中创建 |
| oa_approval_task（扩展） | 保留 id、instance_id FK、approver_id FK、created_at。新增 node_id FK、sequence_no、state、completed_at、resolution_evidence JSON。串行版 UNIQUE(instance_id, sequence_no)，普通索引 (instance_id, state) 和 (approver_id, state, created_at)。取消仅 instance_id 唯一的限制 |
| oa_approval_history（兼容扩展） | 保留原始行与两个触发器，新增可空 task_id FK、caller_app_id、from_state、to_state、request_key。actor_id 继续表示实际员工。新事件的 (instance_id, request_key) 唯一用于命令去重，按 (instance_id, created_at, id) 检索。旧记录没有的字段展示为未知 |

任务节点必须属于实例绑定的流程版本。通过在任务中保存 version_id 并建立 (instance_id, version_id)、(node_id, version_id) 复合外键及目标唯一索引来约束。历史若有关联任务，使用 (instance_id, task_id) 复合外键防止跨实例关联。首期串行使用单一活动任务，状态机和实例行锁共同保证。会签、或签、分支和回退需另行设计节点运行批次、边和汇聚规则。

## 运行与追溯

1. 业务模块校验业务记录和申请人，提交通用业务引用。引擎按业务类型读取当前已发布版本，并固化到实例；后续节点只读取该版本。
2. 策略注册表按 resolver_key 和 resolver_version 选用受控实现，配置须按策略白名单校验。一级请假策略对普通员工只查本部门，负责人本人沿上级链查找，记录访问过的部门。每个候选人校验在职、账号启用且非申请人。无法选人时回滚整个提交、返回管理员可定位的问题。
3. 任务创建时保存负责人 ID、策略版本和选择依据（部门路径、候选淘汰原因），组织变动不更新已有任务；后续节点进入时再按其固定版本解析。旧策略实现保留到所有引用版本退休。组织结构完整快照及证据保留期限待评审。
4. 审批命令在单一事务锁定实例、检查操作者和任务状态、结束任务、创建下一任务或终结实例、追加历史并通知。撤回与审批竞争同一实例锁；重试复用 request_key，重复请求须核对命令一致。通知失败使事务回滚。发起、同意、驳回、撤回须可追溯至实例、员工和来源，未来节点激活等引擎事件需扩展当前 action 枚举。
5. 驳回和撤回均终结当前实例；驳回重提创建新业务记录。终态通过模块契约传回业务侧，具体业务查询由所属模块授权，通用引擎不直接访问业务 Mapper。

## 迁移顺序与退出条件

1. 人工批准后才编写迁移脚本。在副本预演，记录 SHOW CREATE TABLE、实际索引名称、触发器定义、逐表行数，验证备份可恢复。核对每个业务引用、实例与任务基数和历史顺序，对孤儿、未知业务类型、缺失或矛盾历史单列处理。
2. 先加定义表、版本表和可空字段，建立 V1 等价的 LEAVE 单节点已发布版本。MySQL DDL 隐式提交，每步独立登记并验证；不假定能整体回滚。
3. 暂停审批写入。按主键分批回填实例版本、申请人及任务节点，保留已有 ID、时间和实际审批人。按实例状态与确证历史映射任务为待处理、完成、驳回或取消；无法推断者阻止切换。历史仅通过实例和旧任务关系提供兼容视图，不更新旧历史行，不关闭触发器。缺失的调用来源保持未知。
4. 补齐外键和必要的非空约束，先建立以 instance_id 开头的替代索引，再解除旧唯一索引。确认原有外键仍有效。对比迁移前后的历史行、业务键、审批人、待办和通知引用。运行原五种选人案例，并验证两节点顺序执行、并发审批与撤回、重试幂等、发布新版后旧实例继续走旧版。
5. 先保持单节点绑定，切换新版应用并验证，再单独开放多节点。开放前可在停写和结构兼容验证后切回 V1 应用；生成多任务后禁止用 V1 接管，暂停写入，优先前向修复，必要时按恢复点与增量重放方案恢复到隔离实例核对。

待确认事项包括是否需要并行节点、待办人失效后的管理员改派及审计规则、后续节点无人可选时的挂起/干预策略、历史证据保留期和外部身份提供方。正式迁移 SQL 须另行审批。
