# 企业客服 AI Agent（MVP）

本项目用于**本地快速验证**：注册/登录 → 创建会话 → 用户提问 → AI 回复 → 查看历史会话/历史消息。

## 依赖
- Node.js 18+（推荐 20）
- Docker Desktop（用于 Postgres）

## 1. 启动数据库

```bash
cd /Users/smile/Desktop/kefu
docker-compose up -d
```

如果你看到 `failed to connect to the docker API ... docker.sock`，说明 **Docker Desktop 没有启动**；先启动 Docker Desktop 再重试。

可选：pgAdmin `http://localhost:5050`（账号 `admin@local.dev` / `admin`）。

## 2. 配置环境变量

复制根目录的 `.env.example` 为 `.env` 并填写：
- `LLM_BASE_URL`
- `LLM_API_KEY`
- `LLM_MODEL`

后端会读取根目录 `.env`（开发环境）。

## 3. 启动后端

```bash
npm install
npm run dev:backend
```

默认后端：`http://localhost:4001`

## 4. 启动前端

另开终端：

```bash
npm run dev:frontend
```

默认前端：`http://localhost:4000`

## 5. 快速验证（手动）
1. 打开前端，注册账号并登录
2. 新建会话
3. 发送一条消息（如“我想咨询退款政策”）
4. 确认 AI 回复出现
5. 返回会话列表，确认历史会话存在；进入会话确认历史消息存在

## 接口速查（便于调试）
- `POST /auth/register`：注册
- `POST /auth/login`：登录（返回 `{ accessToken }`）
- `GET /auth/me`：当前用户（需 Bearer Token）
- `POST /conversations`：创建会话（需 Bearer Token）
- `GET /conversations`：历史会话（需 Bearer Token）
- `GET /conversations/:id/messages`：历史消息（需 Bearer Token）
- `POST /conversations/:id/messages`：发送用户消息并生成 AI 回复（需 Bearer Token）

