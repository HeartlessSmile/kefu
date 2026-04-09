# kefu-backend（给前端同学的对接文档）

本后端为 **Express + TypeORM + PostgreSQL**，提供：注册/登录（JWT）、会话列表、会话消息（含 LLM 自动回复）。

## 架构概览

这是一个典型的“路由层 → 服务层 → 持久化层”的分层结构：

- **入口/启动（Bootstrap）**：`src/main.ts`
  - 加载环境变量
  - 初始化数据库连接（TypeORM `DataSource`）
  - 注册全局中间件（CORS、JSON body）
  - 挂载路由（`/auth`、`/conversations`）
  - 注册全局错误处理中间件（统一返回 `{code,message,data}`）
- **路由层（Routes）**：`src/routes/*`
  - 定义 HTTP 路径与方法
  - 参数校验（使用 `zod`）
  - 鉴权（JWT middleware）
  - 调用服务层并将结果用 `ok()` 包装返回
- **服务层（Services）**：`src/services/*`
  - 业务逻辑聚合（注册/登录、会话权限校验、消息写入、调用 LLM 生成回复）
  - 通过 TypeORM repository 访问数据库
- **持久化层（Persistence）**：`src/persistence/*`
  - `DataSource` 初始化与实体（TypeORM entities）

对前端同学来说，最重要的约束是：

- **所有接口返回都被统一包装**为 `{ code, message, data }`
- **需要登录的接口**必须带 `Authorization: Bearer <token>`

## 目录结构与文件夹作用

后端核心目录在 `backend/src/`：

- `src/main.ts`
  - **服务入口**。启动 Express、连数据库、挂载路由、注册错误处理中间件、监听端口。
- `src/routes/`
  - **路由层**（controller 的替代）。只做三件事：参数校验、鉴权、调用 service。
  - `auth.routes.ts`：注册/登录/获取当前用户
  - `conversations.routes.ts`：会话 CRUD（本项目主要是 create/list/get）与消息 list/send
- `src/services/`
  - **业务服务层**。可理解为“业务用例”的集合：
  - `auth.service.ts`：注册/登录，签发 JWT
  - `users.service.ts`：用户查询/创建/密码校验（bcrypt）
  - `conversations.service.ts`：会话创建、列表、以及“会话属于当前用户”的权限校验
  - `messages.service.ts`：消息查询、写入 user 消息、调用 LLM 生成 assistant 回复并写入
  - `llm.service.ts`：封装调用大模型（LangChain `ChatOpenAI`）
- `src/persistence/`
  - **数据库层**：
  - `data-source.ts`：TypeORM `DataSource` 初始化（读取 `DATABASE_URL`，并 `synchronize: true`）
  - `entities/`：TypeORM 实体定义（`User` / `Conversation` / `Message`）
- `src/common/`
  - **通用能力**（中间件/响应封装/错误封装）：
  - `http-response.ts`：`ok()` / `fail()` 与 `ApiResponse<T>` 类型
  - `auth-middleware.ts`：JWT 鉴权中间件（解析 Bearer token，挂到 `req.user`）
  - `error-middleware.ts`：全局错误处理中间件（AppError / ZodError 等转为统一响应）
  - `app-error.ts`：应用错误类型（携带 HTTP status）
  - `async-handler.ts`：把 async route handler 的异常交给 `next(err)`

## 快速启动

在项目根目录：

```bash
npm --prefix ./backend run dev
```

默认端口 `4001`，启动成功会看到：

- `[startup] DB connected`
- `[startup] Server listening on :4001`

前端开发环境一般通过代理访问后端（例如 `/api -> http://localhost:4001`）。

## 环境变量（.env）

后端会按顺序加载 `../.env`（项目根目录）和 `backend/.env`。

必需：

- `DATABASE_URL`: PostgreSQL 连接串（TypeORM 使用）
- `LLM_BASE_URL`: 模型服务 Base URL
- `LLM_API_KEY`: 模型服务 API Key

可选：

- `PORT`: 服务端口（默认 `4001`）
- `FRONTEND_ORIGIN`: CORS 允许来源（默认 `http://localhost:4000`）
- `JWT_SECRET`: JWT 密钥（默认 `dev_secret_change_me`，仅开发用）
- `JWT_EXPIRES_IN`: JWT 过期时间（默认 `7d`）
- `LLM_MODEL`: 模型名（默认 `gpt-4o-mini`）

## 统一响应格式

所有接口统一返回：

```ts
type ApiResponse<T> = { code: number; message: string; data: T };
```

- `code === 0`：成功
- `code !== 0`：业务失败（前端应显示 `message`）

HTTP status：

- 参数校验失败：`400`
- 未登录/Token 无效：`401`
- 无权限：`403`
- 资源不存在：`404`
- 冲突（如邮箱已注册）：`409`
- 其它未处理异常：`500`

## 鉴权（JWT Bearer）

登录成功返回 `accessToken`，之后请求在 header 带：

```
Authorization: Bearer <accessToken>
```

需要登录的接口：

- `/auth/me`
- `/conversations/*`

## 接口一览（面向前端）

### 1) 注册

- **POST** `/auth/register`

请求体：

```json
{ "email": "a@b.com", "password": "123456" }
```

返回 `data`：

```json
{ "id": "uuid", "email": "a@b.com", "createdAt": "2026-04-08T..." }
```

### 2) 登录

- **POST** `/auth/login`

请求体：

```json
{ "email": "a@b.com", "password": "123456" }
```

返回 `data`：

```json
{ "accessToken": "..." }
```

### 3) 获取当前用户

- **GET** `/auth/me`（需要登录）

返回 `data`：

```json
{ "userId": "uuid", "email": "a@b.com" }
```

### 4) 创建会话

- **POST** `/conversations`（需要登录）

请求体：

```json
{ "title": "可选标题" }
```

返回 `data`：会话实体（含 `id/userId/title/createdAt/updatedAt`）

### 5) 会话列表

- **GET** `/conversations`（需要登录）

返回 `data`：会话数组（按 `updatedAt DESC`）

### 6) 会话详情

- **GET** `/conversations/:id`（需要登录）

用于校验会话存在且属于当前用户。

### 7) 消息列表

- **GET** `/conversations/:id/messages`（需要登录）

返回 `data`：消息数组（按 `createdAt ASC`）

消息字段：

- `role`: `"user" | "assistant"`
- `content`: 文本内容
- `createdAt`: 时间

### 8) 发送消息（并获取 AI 回复）

- **POST** `/conversations/:id/messages`（需要登录）

请求体：

```json
{ "content": "你好" }
```

返回 `data`：本次生成的 **assistant** 消息（后端会先保存 user 消息，再基于最近 20 条历史生成回复并保存）。

## 常用联调示例（curl）

```bash
# 登录
curl -s http://localhost:4001/auth/login \
  -H "content-type: application/json" \
  -d '{"email":"a@b.com","password":"123456"}'

# 带 token 拉会话列表
curl -s http://localhost:4001/conversations \
  -H "authorization: Bearer <token>"
```

## 数据与约束（了解即可）

- 数据库表由 TypeORM `synchronize` 自动创建/更新（开发便捷，不建议生产用）
- 一个 `Conversation` 属于一个 `User`
- `Message` 归属到 `Conversation` 且按 `userId` 隔离

---

如你希望我再补充：
- “前端错误处理建议（结合你们 `frontend/src/app.ts` 的拦截器）”
- “接口时序图（创建会话 → 发消息 → 回包）”
- “本地 docker-compose 一键起 PG + 后端”

告诉我你想要哪一版即可。
