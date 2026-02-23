# Plexo Sandbox Demo

An interactive React/Vite demonstration of the `@plexo/sandbox` iframe-based microfrontend isolation engine.

## Overview

This application provides a visual and interactive environment to test and demonstrate various sandbox capabilities, including:

- **DOM Injections**: Executing DOM manipulation scripts safely inside a constrained sandbox frame.
- **Event Pollution Handling**: Showcasing how global events inside the sandbox don't affect the host environment.
- **Global Variables Isolation**: Demonstrating the segregation of the global `window` object between the host and the sandbox.

## Development

```bash
pnpm dev
```

Navigate to the local development server URL (usually `http://localhost:5173` or similar configured ports) to view the application in your browser.

## Build

```bash
pnpm build
```
