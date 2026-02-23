# @plexo/sandbox

An iframe-based execution sandbox designed for safe and isolated code evaluation in Plexo microfrontends.

## Features

- **Global Variable Isolation**: Prevents the sandbox environment from leaking or conflicting with host global variables.
- **Event Listener Isolation**: Ensures events like `resize` or `message` registered inside the sandbox are contained and cleaned up cleanly.
- **DOM Injection Constraints**: Evaluates untrusted UI code inside an isolated visual container without polluting the main application.

## Architecture & Lifecycle

The sandbox operates by instantiating a hidden `iframe` to serve as a secure evaluation context. It then intercepts and proxies the `Window` and `Document` objects to maintain strict boundaries.

### Core Architecture Diagram

```mermaid
graph TD
    subgraph Host Environment
        H_Win[Host Window]
        H_Doc[Host Document]
        H_App[Main Application]
    end

    subgraph Sandbox Instance
        S_Iframe[Hidden iframe context]
        S_ProxyWin[Proxy Window]
        S_ProxyDoc[Proxy Document]
        S_Code[Evaluated Code]
    end

    H_App --> |Initializes| Sandbox(Sandbox Manager)
    Sandbox --> |Creates| S_Iframe
    Sandbox --> |Patches| S_ProxyWin
    Sandbox --> |Patches| S_ProxyDoc

    S_Code -.-> |Reads/Writes| S_ProxyWin
    S_ProxyWin -.-> |Filters/Proxies| H_Win

    S_Code -.-> |DOM Operations| S_ProxyDoc
    S_ProxyDoc -.-> |Tagged Appends| H_Doc
```

### Execution Sequence

```mermaid
sequenceDiagram
    participant App as Host App
    participant Sandbox as Sandbox Class
    participant Iframe as iframe context
    participant Proxy as Proxy Layer (Window/Doc/Events)

    App->>Sandbox: new Sandbox()
    App->>Sandbox: init()
    Sandbox->>Iframe: Create hidden iframe & stop defaut loading
    Sandbox->>Proxy: patchWindow(iframeWindow)
    Sandbox->>Proxy: patchDocument(iframeWindow, sandboxId)
    Proxy-->>Sandbox: Return cleanup functions
    Sandbox-->>App: Ready

    App->>Sandbox: eval(code)
    Sandbox->>Iframe: win.eval(code)

    rect rgb(200, 220, 240)
        note right of Iframe: Code Execution Phase
        Iframe->>Proxy: Access global/DOM
        Proxy-->>Iframe: Return isolated or proxied value
    end

    App->>Sandbox: destroy()
    Sandbox->>Proxy: Invoke cleanup functions
    Proxy->>Proxy: Remove event listeners
    Proxy->>Proxy: Remove tagged DOM nodes (<script>, <div> etc.)
    Sandbox->>Iframe: Remove iframe from DOM
    Sandbox-->>App: Destroyed
```

### Technical Details

1. **Window Patching (`patchWindow.ts`)**:
   - Intercepts configurable properties on the window.
   - Synchronizes prototypes of `Object`, `Array`, `Function`, etc., to ensure `instanceof` works seamlessly across the iframe boundary.
   - Saves original constructors and restores them on destruction.
2. **Document Patching (`patchDocument.ts`)**:
   - Tags elements created by the sandbox with a unique `Symbol` (`CREATE_ELEMENT_TAG`).
   - Intercepts `appendChild` and `insertBefore` on the host `Node.prototype`.
   - Uses a DFS cleanup strategy upon destruction to aggressively remove any lingering injected elements.
3. **Event Proxying (`eventProxy.ts`)**:
   - Overrides `addEventListener` and `removeEventListener`.
   - Mentains a local cache of all registered bindings.
   - Automatically unbinds all captured events when the sandbox is destroyed, preventing memory leaks and phantom callbacks.

## Development

```bash
pnpm dev
# Watch mode compilation
```

## Testing

This package uses Playwright for tests.

```bash
pnpm test
```
