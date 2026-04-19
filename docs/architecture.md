# System Architecture

This document describes the high-level architecture of `agentbuild`, a modular monorepo system for building and executing agentic applications. 

## Monorepo Package Structure

`agentbuild` is organized as a monorepo containing multiple packages under the `packages/` directory:

```mermaid
graph TD
    CLI[packages/cli] -->|Depends on| CORE[packages/core]
    TUI[packages/tui] -->|Depends on| CLIENT[packages/client]
    TUI -->|Depends on| CORE
    DESKTOP[packages/desktop] -->|Depends on| CLIENT
    DESKTOP -->|Depends on| CORE
    CLIENT -->|Depends on| CORE
```

### Packages Overview

1. **[core](../packages/core)**: 
   * The runtime engine of the agent.
   * Built on top of **LangGraph**, it coordinates tool registration, model interaction, system prompt building, history loading, checkpointer persistence, and token budget management.
   * Core class: [CodingAgent](../packages/core/src/agent/CodingAgent.ts).

2. **[client](../packages/client)**:
   * React hooks and utilities to interface with the core agent runtime.
   * Decouples user interface rendering from processing logic (allowing clean separation of UI and business logic).
   * Shared by the TUI and Desktop frontends.
   * Core hook: [useAgentTurn](../packages/client/src/hooks/useAgentTurn.ts).

3. **[cli](../packages/cli)**:
   * The command-line entry point (`bin/agentbuild`).
   * Orchestrates booting up the agent and routing to print/headless mode or full interactive TUI mode.
   * Main class: [main.ts](../packages/cli/src/main.ts).

4. **[tui](../packages/tui)**:
   * Interactive Terminal User Interface built using React Ink.
   * Renders the agentic chat interface in alternative terminal screens.
   * Core component: [App.tsx](../packages/tui/src/App.tsx).

5. **[desktop](../packages/desktop)**:
   * Desktop application shell built using Electron-Vite and TailwindCSS.
   * Renders a premium rich desktop user interface.

---

## Technical Stack & Design Principles

* **LangGraph + LangChain:** Used as the execution graph to enable flexible cyclic agent runs (React Agent architecture).
* **Modular Frontends:** TUI (Terminal) and Desktop (GUI) share underlying state hooks implemented in `@agentbuild/client`.
* **Budget Tracking:** Enforces real-time cost tracking to prevent uncontrolled token or monetary budget overrun.
* **Extensible Plugins / MCP:** Leverages the Model Context Protocol (MCP) to seamlessly discover and connect third-party toolkits.
