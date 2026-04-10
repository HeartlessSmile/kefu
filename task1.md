# 迭代1（FAQ 高召回命中策略）— 新增内容与验证方法

本文档对应 `task_plan.md` 中 **迭代1：FAQ 高召回命中策略（P0/P1）** 的已落地内容，包含：
- 新增了哪些能力/代码
- 如何在本地验证「多路召回、阈值分层、冲突决策、可观测字段、运营接口」

> 说明：**低分转 RAG** 在方案中已预留；当前代码在低于 `FAQ_SCORE_REWRITE` 时仍回落 **纯 LLM**（`routeDecision=llm_fallback`），迭代2 接入 RAG 后可改为 `rag_pending` / 检索链路。

## 1. 迭代1 已新增/变更的能力

### 1.1 FAQ 多路召回与综合分（0–1）

- **变更服务**：`backend/src/services/faq.service.ts`
- **召回信号**：
  - **关键词 + 每条 FAQ 的别名词条**（`aliases`）：在「扩展后的用户问题」上做子串命中（与迭代0 思路一致，粒度更细）。
  - **文本相似度**：用户问题 vs 标准问题/答案片段，采用 **字 bigram Jaccard** 与 **词级 Jaccard** 的组合（兼顾中英文混合）。
- **全局别名词典**（跨 FAQ）：`backend/src/config/faq-global-synonyms.ts`  
  用户问题中出现键名时，会在匹配阶段扩展出同义表述，提高召回（可按业务增删，**无需改匹配代码**）。

### 1.2 阈值分层与冲突处理

- **环境变量**（见根目录 `.env.example`）：
  - `FAQ_SCORE_DIRECT`（默认 `0.62`）：≥ 此值 → **直出标准答案**（`routeDecision=faq_direct`）。
  - `FAQ_SCORE_REWRITE`（默认 `0.38`）：介于 `REWRITE` 与 `DIRECT` 之间 → **调用 LLM 仅依据标准答案改写**（`routeDecision=faq_llm_rewrite`）。
  - 低于 `REWRITE` → **回落 LLM 自由对话**（`routeDecision=llm_fallback`）。
- **多条 FAQ 同时可命中时**：按综合分降序；若分相同，则 **`priority` 降序**，再 **`updatedAt` 新者优先**。

### 1.3 消息路由与 LLM 改写

- **变更服务**：`backend/src/services/messages.service.ts`  
  按 `FaqService.routeQuery()` 的结果分支：直出 / `LlmService.rewriteFaqAnswer()` / `generateReply()`。
- **变更服务**：`backend/src/services/llm.service.ts`  
  新增 `rewriteFaqAnswer`：约束模型**不得编造标准答案之外的事实**。

### 1.4 可观测字段（落库 + 日志）

- **变更实体**：`backend/src/persistence/entities/message.entity.ts`
  - `faqScore`：综合分（0–1，未命中 FAQ 路径时仍为最佳候选分数，便于分析「差一点命中」）。
  - `routeDecision`：`faq_direct` | `faq_llm_rewrite` | `llm_fallback`（`rag_pending` 类型已预留）。
- **日志**：`console.info("[chat.route]", { source, routeDecision, faqId, faqScore, faqKeywordScore, faqTextSim })`

### 1.5 FAQ 数据模型与运营接口

- **变更实体**：`backend/src/persistence/entities/faq.entity.ts`  
  - 新增 `aliases`（string[]）：每条 FAQ 的别名词条。
- **变更路由**：`backend/src/routes/faqs.routes.ts`
  - `POST /faqs`：创建时可带 `aliases`。
  - `PATCH /faqs/:id`：部分更新（启停、优先级、文案、关键词、别名等）。
  - `POST /faqs/import`：批量导入 `{ items: [ ... ] }`（与单条创建字段一致）。

### 1.6 前端 FAQ 管理页

- **变更**：`frontend/src/pages/Faqs/index.tsx`
  - 别名录入、列表展示别名。
  - **批量导入 JSON**（支持数组或 `{ items: [...] }`）。
  - 列表项 **启用/停用**（调用 `PATCH`）。

## 2. 本地验证（手动自测）

前置与迭代0相同：Postgres、`.env`（含 `DATABASE_URL`、LLM 相关）、后端 `http://localhost:4001`、前端可 `http://localhost:4000/faqs`。

### 2.1 配置阈值（可选）

在 `.env` 中设置（便于压出三种 `routeDecision`）：

```bash
FAQ_SCORE_DIRECT=0.62
FAQ_SCORE_REWRITE=0.38
```

### 2.2 登录后创建一条高置信 FAQ（关键词齐全）

前端在 `/faqs` 单条保存，或使用 curl（与迭代0一致）并增加 `aliases`：

```bash
curl -s -X POST "http://localhost:4001/faqs" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "question": "如何重置密码？",
    "answer": "你可以在登录页点击【忘记密码】进行重置。",
    "keywords": ["重置", "密码", "忘记密码"],
    "aliases": ["口令"],
    "enabled": true,
    "priority": 10
  }'
```

发送与关键词强相关的问题，应出现 **`routeDecision=faq_direct`**（或 `source` 为 `faq`），助手消息 `faqScore` 较高。

### 2.3 验证「中分改写」路径

- 将 `FAQ_SCORE_DIRECT` **临时调高**（例如 `0.95`），保持 `FAQ_SCORE_REWRITE=0.38`，重启后端。
- 用同一 FAQ 发送与标准问题**部分相关**、但关键词命中不完全的提问（依赖文本相似度）。
- 期望：后端日志与落库消息 **`routeDecision=faq_llm_rewrite`**，回复仍为基于标准答案的改写，而非完全自由发挥。

### 2.4 验证「低分回落 LLM」

- 将 `FAQ_SCORE_REWRITE` **临时调高**（例如 `0.99`），重启后端。
- 发送与 FAQ 无关的问题，期望 **`routeDecision=llm_fallback`**，`faqId` 为空，`source` 为 `llm`。

### 2.5 验证批量导入与 PATCH

- 前端「批量导入」粘贴：

```json
{
  "items": [
    {
      "question": "如何联系客服？",
      "answer": "请在工作日 9:00-18:00 发邮件至 support@example.com。",
      "keywords": ["客服", "联系"],
      "enabled": true,
      "priority": 5
    }
  ]
}
```

- 列表开关 **停用**，再请求 `GET /faqs?enabled=true` 应不再出现该条；`PATCH` 可再改回启用。

### 2.6 验证消息历史中的新字段

```bash
curl -s "http://localhost:4001/conversations/$CONV_ID/messages" \
  -H "Authorization: Bearer $TOKEN"
```

助手消息应包含 **`faqScore`、`routeDecision`**（与 `source`、`faqId` 一致）。

## 3. 与验收标准对照

| 验收项 | 说明 |
|--------|------|
| 命中策略多路召回 | 关键词 + 全局/条目别名 + 文本相似度；冲突按 `priority` + `updatedAt`。 |
| 阈值分层 | 直出 / LLM 改写 / 回落 LLM；低分 RAG 在迭代2 接入。 |
| 运营可维护 | 单条创建、别名、批量导入、PATCH 启停、优先级调整（前端列表可启停；优先级可通过 PATCH 或导入）。 |
| FAQ 更新后无需发版 | 数据与词典均在库或配置文件中，无需改代码即可生效。 |

## 4. 常见问题排查

- **改写路径不触发**：综合分仍高于 `FAQ_SCORE_DIRECT`；可调高 `DIRECT` 或降低关键词命中比例。
- **误命中**：调高 `FAQ_SCORE_DIRECT` / `FAQ_SCORE_REWRITE`，或收紧关键词与别名；迭代1 以高召回为主，误命中需结合业务调参。
- **数据库列未出现**：确认 `synchronize: true` 已执行且后端启动无报错；生产环境应迁移而非依赖 synchronize。
