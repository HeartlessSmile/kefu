# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

企业客服 AI Agent MVP 项目，用于本地快速验证。功能：注册/登录 → 创建会话 → 用户提问 → AI 回复 → 查看历史会话/消息。

## 常用命令

### 启动数据库
```bash
docker-compose up -d
```

### 安装依赖
```bash
npm install
```

### 启动开发环境
```bash
# 同时启动前后端
npm run dev

# 仅后端 (端口 4001)
npm run dev:backend

# 仅前端 (端口 4000)
npm run dev:frontend
```

### 构建生产版本
```bash
npm run build -w backend
npm run build -w frontend
```

## 架构概览

项目采用 monorepo 结构（npm workspaces），前后端分离：

### 后端 (backend/)
- **技术栈**：Express + TypeORM + PostgreSQL + LangChain
- **入口**：`src/main.ts`
- **分层架构**：路由层 → 服务层 → 持久化层

目录结构：
- `src/routes/` - 路由层，参数校验（zod）、鉴权、调用 service
- `src/services/` - 业务逻辑层
- `src/persistence/` - 数据库层（TypeORM DataSource + entities）
- `src/common/` - 中间件、响应封装、错误处理

### 前端 (frontend/)
- **技术栈**：React + Umi Max + Ant Design
- **配置**：`.umirc.ts`
- **路由**：
  - `/login` - 登录
  - `/register` - 注册
  - `/conversations` - 会话列表
  - `/chat/:id` - 聊天页面

## 环境变量

复制 `.env.example` 为 `.env`，必需配置：
- `DATABASE_URL` - PostgreSQL 连接串
- `LLM_BASE_URL` - 模型服务 Base URL
- `LLM_API_KEY` - 模型服务 API Key
- `LLM_MODEL` - 模型名（默认 gpt-4o-mini）

## API 规范

### 统一响应格式
```ts
{ code: number; message: string; data: T }
```
- `code === 0` 表示成功

### 鉴权
需要登录的接口需携带 `Authorization: Bearer <token>`

### 主要接口
- `POST /auth/register` - 注册
- `POST /auth/login` - 登录（返回 accessToken）
- `GET /auth/me` - 当前用户
- `POST /conversations` - 创建会话
- `GET /conversations` - 会话列表
- `GET /conversations/:id/messages` - 消息历史
- `POST /conversations/:id/messages` - 发送消息并获取 AI 回复

## 数据模型

- **User**：用户
- **Conversation**：会话（属于 User）
- **Message**：消息（role: user/assistant）

TypeORM `synchronize: true` 自动同步表结构（开发便捷，不建议生产使用）。
