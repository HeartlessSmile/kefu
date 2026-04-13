# 迭代2（本地 Markdown 知识库 RAG）— 新增内容与验证方法

本文档对应 `task_plan.md` 中 **迭代2：本地 Markdown 知识库 RAG（P1）** 的已落地内容。

## 1. 新增能力概览

### 1.1 基础设施

- **PostgreSQL**：`docker-compose.yml` 使用 **`pgvector/pgvector:pg16`** 镜像，支持 `vector` 类型与向量检索。
- **启动时建表**：`backend/src/persistence/knowledge-schema.ts` 在 `initDataSource` 后执行，创建扩展 `vector` 与表：
  - `knowledge_chunks`：切片文本 + `embedding vector(dim)`
  - `knowledge_indexed_files`：文件 `content_hash`（SHA-256），用于**增量索引**跳过未改文件。

### 1.2 索引流水线

- **切片**：**LangChain** `@langchain/textsplitters` 的 **`MarkdownTextSplitter`**（`langchain-knowledge.ts`），默认约 1200 字、重叠约 120 字；可用 **`KNOWLEDGE_CHUNK_SIZE` / `KNOWLEDGE_CHUNK_OVERLAP`** 调整。
- **向量**：**LangChain** `@langchain/openai` 的 **`OpenAIEmbeddings`**（`embedding.service.ts`），OpenAI 兼容 **`/v1/embeddings`**（与聊天共用 Base URL / API Key，可用 **`EMBEDDING_BASE_URL`** 覆盖）。
- **入库脚本**：
  - `npm run index:knowledge -w backend` — **增量**（默认）
  - `npm run index:knowledge:full -w backend` — **全量**（`TRUNCATE` 后重建）
- **逻辑**：`backend/src/services/knowledge-index.service.ts`  
  - 递归扫描 `KNOWLEDGE_DIR` 下所有 `.md`（默认：**仓库根目录 `knowledge/`**）。  
  - **增量**：若某文件哈希与 `knowledge_indexed_files` 一致则跳过；否则删除该 `source_path` 的旧 chunk 再写入。  
  - 删除磁盘上已不存在的路径对应的库内行（孤儿清理）。

### 1.3 对话路由（FAQ → RAG → LLM）

- **变更**：`backend/src/services/messages.service.ts`  
  - FAQ 直出 / 改写不变。  
  - 当 FAQ 路由为 **`llm_fallback`** 时：先做 **向量检索** → 若最佳命中距离 ≤ **`RAG_MAX_DISTANCE`**，则 **`source=rag`**、`routeDecision=rag`，并调用 **`LlmService.generateRagReply`**（仅依据检索片段）。  
  - 否则 **`source=llm`**、`routeDecision=llm_fallback`，走原 **`generateReply`**。
- **变更**：`backend/src/services/llm.service.ts` — 新增 **`generateRagReply`**，约束模型不得编造片段外信息。
- **变更**：`backend/src/services/rag.service.ts` — 余弦距离排序、`RAG_TOP_K`、同路径去重保留最优一条。

### 1.4 可观测与溯源

- **变更**：`backend/src/persistence/entities/message.entity.ts` — 助手消息增加 **`ragRefs`**（JSON 字符串）：含 FAQ 侧快照、RAG 片段路径/标题/距离，或仅 `ragAttempt`（未过阈值时）。

### 1.5 环境变量

见根目录 **`.env.example`**：`EMBEDDING_PROVIDER`（`openai` | `xfyun`）、`EMBEDDING_MODEL`、`EMBEDDING_DIMENSION`、`RAG_TOP_K`、`RAG_MAX_DISTANCE`、`KNOWLEDGE_DIR`（可选），以及讯飞专用 `XFYUN_EMB_*`（见下文）。

### 1.6 讯飞星火 Embedding（可选）

对接 [讯飞新版 Embedding API](https://www.xfyun.cn/doc/spark/Embedding_api.html)，鉴权遵循 [HTTP 通用鉴权](https://www.xfyun.cn/doc/spark/http_url_authentication.html)。

- 设置 **`EMBEDDING_PROVIDER=xfyun`**，并配置 **`XFYUN_EMB_APP_ID`**（或 `XFYUN_APP_ID`）、**`XFYUN_EMB_API_KEY`**、**`XFYUN_EMB_API_SECRET`**（控制台应用信息）。
- **`EMBEDDING_DIMENSION=2560`**（文档：返回向量 2560 维；未单独设置 `EMBEDDING_DIMENSION` 且 provider 为 xfyun 时，启动建表默认按 2560）。
- 索引走 **`domain=para`**，检索走 **`domain=query`**；单条文本约 **2K** 上限，超长会自动截断 UTF-8。
- **切换维度**（如 1536↔2560）时须 **`TRUNCATE knowledge_chunks`** 或删表后 **`index:knowledge:full`**，否则 `vector` 列维度不一致会报错。

---

## 2. 重要：数据库镜像与数据卷

若你之前用的是 **纯 `postgres` 镜像** 且已有数据卷，切换到 **`pgvector/pgvector`** 后建议：

1. **备份**需要的数据。  
2. 停止并删除旧卷后重建（会清空库）：

```bash
cd /path/to/kefu
docker compose down -v
docker compose up -d
```

然后重新跑应用（TypeORM 会建业务表），再执行 **FAQ / 用户** 等数据是否需要从备份恢复自行决定。

---

## 3. 本地验证步骤

### 3.1 配置 `.env`

- `DATABASE_URL`、`LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`  
- **必须单独配置向量模型**（与聊天模型不同）：
  - `EMBEDDING_MODEL`：须为**支持 Embeddings API 的模型**（如 `text-embedding-3-small`、`text-embedding-ada-002`）。若与 `LLM_MODEL` 填成同一个聊天模型，接口会返回 **「The model does not support Embeddings API」**。
  - `EMBEDDING_DIMENSION`：须与所选嵌入模型输出维度一致（常见 **1536**）。
- 若 Embedding 与聊天**不是同一网关**，再设置 `EMBEDDING_BASE_URL`（OpenAI 兼容的 `/v1` 前缀）。

**使用讯飞向量时**：设置 `EMBEDDING_PROVIDER=xfyun` 与 `XFYUN_EMB_*`，**不必**再为向量配置 OpenAI 的 `EMBEDDING_MODEL`；聊天仍用原有 `LLM_*`。

### 3.2 启动 Postgres 与后端

```bash
docker compose up -d
npm run dev:backend
```

确认日志有 `[startup] DB connected`（无 `vector` / 建表错误）。

### 3.3 建立知识库索引

仓库已带示例：`knowledge/产品说明.md`（含演示用语 **`KEFU_RAG_SAMPLE_PHRASE_2026`**）。

在 **仓库根目录** 或 **`backend/`** 下执行（脚本默认解析到 **`../knowledge`** 当 `KNOWLEDGE_DIR` 未设置且 cwd 为 `backend`）：

```bash
npm run index:knowledge:full -w backend
```

应输出类似：`[index:knowledge] full { indexedFiles: 1, chunks: N }`。

### 3.4 验证 RAG 命中

1. 登录后创建会话，发送 **不与 FAQ 强绑定**、但与 `产品说明.md` 内容相关的问题，例如：  
   - 「**KEFU_RAG_SAMPLE_PHRASE_2026** 是什么？」  
2. 期望：助手消息 **`source` 为 `rag`**（若接口返回该字段），或从 **`GET /conversations/:id/messages`** 查看 **`routeDecision` 为 `rag`**，且 **`ragRefs`** JSON 中含 `chunks` 与 `sourcePath`。  
3. 后端控制台 `[chat.route]` 中 **`source`** 为 **`rag`**。

### 3.5 验证「证据不足」走纯 LLM

- 临时将 **`RAG_MAX_DISTANCE` 调为 `0.01`** 并重启后端，再问同一问题，应更易出现 **`source=llm`**，**`ragRefs`** 中可见 **`ragAttempt.bestDistance`**。

### 3.6 验证增量索引

1. 修改 `knowledge/产品说明.md` 任意一行，保存。  
2. 再执行 **`npm run index:knowledge -w backend`**（不要 `--full`），应只更新变更文件对应 chunk。  
3. 再次提问与修改内容相关的问题，回答应体现最新文案。

---

## 4. 验收标准对照（task_plan）

| 项 | 说明 |
|----|------|
| 扫描本地 Markdown、切片、入库向量 | 已实现；索引命令见上。 |
| 全量 + 增量 | `--full` 与默认增量。 |
| 检索 topK + 去重 | `RAG_TOP_K` + 同路径保留最优。 |
| 上下文与模板 | `generateRagReply` 附带来源路径与标题；不足时模型须说明未找到。 |
| 可追溯 | `messages.ragRefs` JSON。 |

---

## 5. 常见问题

- **`extension vector does not exist`**：未使用 pgvector 镜像或未重建库；按上文切换镜像并 `docker compose up -d`。  
- **Embedding 400/维度错误**：`EMBEDDING_DIMENSION` 与模型输出维数不一致。  
- **始终走 LLM**：未建索引、或 `RAG_MAX_DISTANCE` 过严、或问题与切片语义距离过大；可调高 `RAG_MAX_DISTANCE` 或改进文档与关键词。  
- **`KNOWLEDGE_DIR` 找不到文件**：设为绝对路径，或从 `backend` 目录运行脚本并保证 `../knowledge` 存在。
