# AI智能客服迭代方案（RAG/FAQ优先）

## 目标与范围
- 目标：在现有 MVP 基础上，优先实现“知识可控、命中稳定、可持续迭代”的 AI 客服能力。
- 范围：先接入本地 Markdown 知识库，并采用 FAQ 高召回优先策略（命中优先，不命中再走 RAG/LLM）。
- 成功标准：内部 10-50 用户场景下，常见问题命中率与回答一致性显著提升，且具备评测与调参闭环。

## 当前基线（已具备）
- 已有注册/登录/JWT、会话与消息存储、LLM 调用、前后端联调闭环。
- 关键代码位于：
  - 后端入口与中间件：[backend/src/main.ts](backend/src/main.ts)
  - 消息编排：[backend/src/services/messages.service.ts](backend/src/services/messages.service.ts)
  - LLM 调用封装：[backend/src/services/llm.service.ts](backend/src/services/llm.service.ts)
  - 鉴权签发与校验：[backend/src/services/auth.service.ts](backend/src/services/auth.service.ts)、[backend/src/common/auth-middleware.ts](backend/src/common/auth-middleware.ts)
  - 数据源配置：[backend/src/persistence/data-source.ts](backend/src/persistence/data-source.ts)
  - 前端聊天页：[frontend/src/pages/Chat/index.tsx](frontend/src/pages/Chat/index.tsx)
  - 前端会话页：[frontend/src/pages/Conversations/index.tsx](frontend/src/pages/Conversations/index.tsx)

## 分阶段迭代

### 迭代0（第1周）：FAQ/RAG 基础设施（P0）
**目标**：先搭出可演进的检索与路由骨架。

- 数据层与配置
  - 新增 FAQ 数据模型（问题、标准答案、关键词、是否启用、优先级）。
  - 预留知识分片与向量索引表结构（可先用 PostgreSQL + pgvector 或兼容替代）。
  - 补充 RAG 相关环境变量与启动校验（embedding 模型、检索 topK、命中阈值）。
- 服务层骨架
  - 在消息服务中拆出 `queryRouter`：`FAQRoute -> RAGRoute -> LLMFallback`。
  - 统一返回“命中来源”字段（`faq`/`rag`/`llm`），便于后续评估。
- 安全与稳定底座（最小集）
  - 保持统一错误格式、健康检查、LLM 超时控制，避免新链路引入不稳定。

**验收标准**
- 单条问题可在日志/响应中看到命中来源。
- FAQ 与非 FAQ 问题都能走通，不出现接口中断。

### 迭代1（第2周）：FAQ 高召回命中策略（P0/P1）
**目标**：快速提高常见问题命中率与一致性。

- 命中策略（按你选择的“高召回优先”）
  - 多路召回：`关键词命中 + 文本相似度 + 别名词典`。
  - 阈值分层：高分直接命中；中分进入 LLM 重写标准答案；低分转 RAG。
  - 冲突处理：多条 FAQ 命中时按优先级与最新更新时间决策。
- 运营可维护
  - 提供 FAQ 管理最小能力（导入/启停/优先级调整，先用后台脚本或简易接口）。
  - 增加 FAQ 命中日志字段（faqId、score、routeDecision）。

**验收标准**
- Top 常见问题集命中率达到预期（建议先设 60%-75% 目标区间）。
- FAQ 更新后无需改代码即可生效。

### 迭代2（第3-4周）：本地 Markdown 知识库 RAG（P1）
**目标**：把“FAQ 覆盖不到的问题”稳定导向知识库回答。

- 知识接入流程
  - 支持扫描本地 Markdown 目录，按 chunk 规则切片并入库向量。
  - 建立离线索引命令（全量 + 增量），用于文档更新后重建/增量更新。
- 检索与生成
  - 检索策略：`semanticTopK + rerank`（可先简化为 topK + 去重）。
  - 上下文拼装：限制 token 预算，附带来源片段标题，减少幻觉。
  - 回答模板：优先依据检索证据作答，证据不足时明确“未找到”。

**验收标准**
- 新增/修改 Markdown 后，可通过索引命令在对话中命中最新内容。
- RAG 回答可追溯来源片段，且“编造答案”明显下降。

### 迭代3（第5-6周）：评测、调参与运营闭环（P1）
**目标**：让系统进入“可量化优化”状态。

- 评测集与回归
  - 建立最小评测集（FAQ 问题、知识库问题、边界问题各一组）。
  - 每次发布执行离线评测，输出命中率、正确率、平均延迟。
- 线上指标
  - 采集路由分布（FAQ/RAG/LLM）、失败率、响应时延、成本估算。
  - 按阈值与 topK 建立调参手册，形成每周优化节奏。
- 质量保障
  - 为 `queryRouter` 与检索流程补核心单测/集成测试。

**验收标准**
- 每次迭代都能看到核心指标变化，并可解释原因。
- FAQ/RAG 调参有明确流程，不再依赖“拍脑袋”。

## RAG路由图
```mermaid
flowchart LR
UserQuestion --> QueryRouter
QueryRouter -->|"highRecallMatch"| FAQAnswer
QueryRouter -->|"faqLowConfidence"| RAGRetriever
RAGRetriever --> ContextAssembler
ContextAssembler --> LLMResponder
QueryRouter -->|"noFaqNoDoc"| LLMFallback
FAQAnswer --> FinalResponse
LLMResponder --> FinalResponse
LLMFallback --> FinalResponse
```

## 优先级清单（落地顺序）
- 第一优先：`FAQ 数据模型 + queryRouter + 命中来源可观测`。
- 第二优先：`高召回 FAQ 策略（多路召回 + 阈值分层）`。
- 第三优先：`Markdown RAG（切片、索引、检索、证据化回答）`。
- 第四优先：`评测集、指标看板、调参流程`。

## 风险与应对
- FAQ 召回过高导致误命中：用分层阈值与冲突决策减少错误直出。
- 文档质量不一致导致 RAG 噪声：先建立文档规范与分片规则，再放大知识覆盖。
- 指标缺失导致无法优化：迭代1起强制记录 routeDecision、score、latency。
