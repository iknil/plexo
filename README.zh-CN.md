# Plexo Monorepo

Plexo 是一个专注于提供基于 iframe 的微前端隔离沙盒项目。本仓库是一个使用 `pnpm` 管理的 monorepo。

## 目录结构

- [`packages/sandbox`](./packages/sandbox): 核心 `@plexo/sandbox` 依赖包。基于 iframe 的沙盒实现。
- [`apps/sandbox-demo`](./apps/sandbox-demo): 基于 Vite/React 的交互式演示应用，用于展示沙盒引擎的各项功能。

## 快速开始

### 环境依赖

- Node.js >= 18
- pnpm >= 8

### 安装

```bash
pnpm install
```

### 可用命令

- `pnpm dev`: 启动各应用程序的本地开发服务器。
- `pnpm build`: 构建所有 packages 和 apps。
- `pnpm lint`: 在所有 packages 和 apps 上运行 ESLint。
