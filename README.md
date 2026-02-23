# Plexo Monorepo

Plexo is a project that provides an iframe-based sandbox for microfrontend isolation. This repository is a monorepo managed with `pnpm`.

## Structure

- [`packages/sandbox`](./packages/sandbox): The core `@plexo/sandbox` package. An iframe-based sandbox implementation.
- [`apps/sandbox-demo`](./apps/sandbox-demo): An interactive Vite/React demonstration of the sandbox engine's capabilities.

## Getting Started

### Prerequisites

- Node.js >= 18
- pnpm >= 8

### Installation

```bash
pnpm install
```

### Scripts

- `pnpm dev`: Starts the development servers for applications.
- `pnpm build`: Builds all packages and applications.
- `pnpm lint`: Runs ESLint on packages and applications.
