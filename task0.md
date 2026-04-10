# 迭代0（FAQ 优先路由骨架）— 新增内容与验证方法

本文档对应 `task_plan.md` 中 **迭代0：FAQ/RAG 基础设施（P0）** 的已落地内容，包含：
- 新增了哪些能力/代码
- 如何在本地快速验证“FAQ 命中优先 + 命中来源可观测”

> 说明：本迭代只实现 **FAQ（关键词高召回的最小版）-> LLM fallback**。RAG 检索链路会在后续迭代补齐。

## 1. 迭代0已新增/变更的能力

### 1.1 FAQ 数据模型（表：`faqs`）
- **新增实体**：`backend/src/persistence/entities/faq.entity.ts`
- **字段**：
  - `question`：标准问题
  - `answer`：标准答案
  - `keywords[]`：关键词数组（用于最小命中）
  - `enabled`：是否启用
  - `priority`：优先级（冲突时优先）
  - `createdAt / updatedAt`

### 1.2 Message 增加“命中来源”可观测字段（表：`messages`）
- **变更实体**：`backend/src/persistence/entities/message.entity.ts`
- **新增字段**：
  - `source`: `"faq" | "rag" | "llm"`（当前会写入 `faq` 或 `llm`）
  - `faqId`: 命中的 FAQ id（未命中为 `null`）

### 1.3 消息发送链路增加 `queryRouter` 骨架（FAQ 优先）
- **变更服务**：`backend/src/services/messages.service.ts`
- **当前路由策略**：
  - 先用 `FaqService.match()` 做关键词命中（高召回最小版）
  - 命中：直接返回 FAQ 标准答案（`source="faq"`）
  - 未命中：调用原 LLM 回复（`source="llm"`）
- **日志**：输出一条 `console.info("[chat.route]", {...})`，包含 `source / faqId / faqScore` 等字段

### 1.4 FAQ 最小管理接口（需登录）
- **新增路由**：`backend/src/routes/faqs.routes.ts`
- **挂载**：`backend/src/main.ts`（`/faqs`）
- **接口**：
  - `POST /faqs`：创建 FAQ
  - `GET /faqs?enabled=true&q=xxx`：列表与检索（便于核对录入）

### 1.5 DataSource 注册新实体
- **变更**：`backend/src/persistence/data-source.ts`
- **新增 entities**：`Faq`

## 2. 本地验证（手动自测）步骤

### 2.1 前置条件
- Postgres 已启动（`docker-compose up -d`）
- 根目录 `.env` 已配置（至少 `DATABASE_URL`、`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`）
- 后端启动（默认 `http://localhost:4001`）

### 2.2 注册/登录拿 token

```bash
curl -s -X POST "http://localhost:4001/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com","password":"123456"}'
```

```bash
curl -s -X POST "http://localhost:4001/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"demo@example.com","password":"123456"}'
```

返回示例（`data.accessToken`）：

```json
{ "code": 0, "message": "ok", "data": { "accessToken": "..." } }
```

把 token 保存到环境变量（手动复制粘贴）：

```bash
export TOKEN="把上一步 accessToken 粘贴到这里"
```

### 2.3 创建一条 FAQ

```bash
curl -s -X POST "http://localhost:4001/faqs" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "question": "如何重置密码？",
    "answer": "你可以在登录页点击【忘记密码】进行重置。",
    "keywords": ["重置", "密码", "忘记密码"],
    "enabled": true,
    "priority": 10
  }'
```

### 2.4 列表查看 FAQ 是否已写入

```bash
curl -s "http://localhost:4001/faqs?enabled=true&q=密码" \
  -H "Authorization: Bearer $TOKEN"
```

### 2.5 创建会话

```bash
curl -s -X POST "http://localhost:4001/conversations" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"title":"迭代0验证"}'
```

返回里的 `data.id` 就是 `conversationId`，保存下来：

```bash
export CONV_ID="把 data.id 粘贴到这里"
```

### 2.6 发送命中关键词的问题（应走 FAQ）

```bash
curl -s -X POST "http://localhost:4001/conversations/$CONV_ID/messages" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"content":"我忘记密码了，怎么重置？"}'
```

期望现象：
- 返回的 assistant message 的 `data.source` 为 `"faq"`
- `data.faqId` 非空
- 后端控制台出现 `[chat.route]` 日志，`source=faq`

### 2.7 发送不命中的问题（应走 LLM fallback）

```bash
curl -s -X POST "http://localhost:4001/conversations/$CONV_ID/messages" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"content":"帮我总结一下本产品的核心价值"}'
```

期望现象：
- 返回的 assistant message 的 `data.source` 为 `"llm"`
- `data.faqId` 为空
- 后端控制台出现 `[chat.route]` 日志，`source=llm`

### 2.8 查看消息历史（确认 source/faqId 已落库）

```bash
curl -s "http://localhost:4001/conversations/$CONV_ID/messages" \
  -H "Authorization: Bearer $TOKEN"
```

期望现象：
- 列表中 assistant 消息包含 `source` 与 `faqId` 字段（若前端未展示，可用此接口确认）

## 3. 常见问题排查
- **`DataSource not initialized`**：确认后端启动日志出现 `[startup] DB connected`。
- **401 未登录**：确认请求头为 `Authorization: Bearer $TOKEN` 且 token 未过期。
- **FAQ 不命中**：检查 `keywords` 是否包含在提问文本中（当前匹配逻辑为 `includes`，大小写不敏感）。

