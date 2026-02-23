# @plexo/sandbox

一个基于 iframe 的运行沙盒，专为 Plexo 微前端应用提供安全、隔离的代码执行环境。

## 特性

- **全局变量隔离**: 防止沙盒环境与宿主机的全局变量发生泄露或冲突。
- **事件监听器隔离**: 确保沙盒内部注册的事件（如 `resize` 或 `message`）受到限制，并在沙盒销毁时被彻底清理。
- **DOM 注入限制**: 在隔离的可视容器内执行不受信任的 UI 控制代码，而不污染主应用。

## 架构与生命周期

沙盒的核心原理是通过实例化一个隐藏的 `iframe` 作为安全的执行上下文，随后拦截并代理 `Window` 和 `Document` 对象，以维持严格的边界隔离。

### 核心架构图

```mermaid
graph TD
    subgraph 宿主环境
        H_Win[Host Window]
        H_Doc[Host Document]
        H_App[主应用]
    end

    subgraph 沙盒实例
        S_Iframe[隐藏 iframe 上下文]
        S_ProxyWin[Proxy Window]
        S_ProxyDoc[Proxy Document]
        S_Code[执行代码]
    end

    H_App --> |初始化| Sandbox(沙盒管理器)
    Sandbox --> |创建| S_Iframe
    Sandbox --> |代理| S_ProxyWin
    Sandbox --> |代理| S_ProxyDoc

    S_Code -.-> |读取/写入| S_ProxyWin
    S_ProxyWin -.-> |过滤/代理| H_Win

    S_Code -.-> |DOM 操作| S_ProxyDoc
    S_ProxyDoc -.-> |带有标记的添加| H_Doc
```

### 执行时序图

```mermaid
sequenceDiagram
    participant App as 宿主应用
    participant Sandbox as 沙盒实例
    participant Iframe as iframe 上下文
    participant Proxy as 代理层 (Window/Doc/Events)

    App->>Sandbox: new Sandbox()
    App->>Sandbox: init()
    Sandbox->>Iframe: 创建隐藏 iframe 并停止默认加载
    Sandbox->>Proxy: patchWindow(iframeWindow)
    Sandbox->>Proxy: patchDocument(iframeWindow, sandboxId)
    Proxy-->>Sandbox: 返回清理函数
    Sandbox-->>App: 初始化完成

    App->>Sandbox: eval(code)
    Sandbox->>Iframe: win.eval(code)

    rect rgb(200, 220, 240)
        note right of Iframe: 代码执行阶段
        Iframe->>Proxy: 访问全局变量或 DOM
        Proxy-->>Iframe: 返回隔离或代理后的值
    end

    App->>Sandbox: destroy()
    Sandbox->>Proxy: 调用清理函数
    Proxy->>Proxy: 移除事件监听器
    Proxy->>Proxy: 移除带有标记的 DOM 节点 (<script>, <div> 等)
    Sandbox->>Iframe: 从宿主 DOM 中移除 iframe
    Sandbox-->>App: 销毁完成
```

### 技术细节

1. **Window 代理 (`patchWindow.ts`)**:
   - 拦截 window 上的可配置属性，防止全局变量污染。
   - 同步 `Object`、`Array`、`Function` 等的原型，以确保 `instanceof` 等类型推断在穿越 iframe 边界时依然准确。
2. **Document 代理 (`patchDocument.ts`)**:
   - 对沙盒创建的元素打上唯一的 `Symbol` 标记 (`CREATE_ELEMENT_TAG`)。
   - 拦截宿主 `Node.prototype` 上的 `appendChild` 和 `insertBefore` 操作。
   - 在销毁时使用深度优先搜索（DFS）策略，彻底清除所有注入的 DOM 元素。
3. **事件代理 (`eventProxy.ts`)**:
   - 重写 `addEventListener` 与 `removeEventListener`。
   - 内部维护一个缓存字典追踪所有绑定的事件。
   - 在沙盒销毁时自动解绑所有事件，防止内存泄漏和幽灵回调。

## 开发

```bash
pnpm dev
# 监听模式编译
```

## 测试

本包使用 Playwright 进行自动化测试。

```bash
pnpm test
```
