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
   * [BaseAgent](../packages/core/src/agent/BaseAgent.ts) — core engine.
   * [CodingAgent](../packages/core/src/agent/CodingAgent.ts) (Build) and [CoworkAgent](../packages/core/src/agent/CoworkAgent.ts) (Cowork) extend BaseAgent.
   * Factory: [createAgent()](../packages/core/src/agent/factory.ts). See [multi_agent.md](multi_agent.md).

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
   * **Build** and **Cowork** mode tabs. See [desktop_modes.md](desktop_modes.md).

---

## Multi-Agent & Execution Environments

```mermaid
flowchart LR
    User --> Mode["Build / Cowork mode"]
    Mode --> Primary["Primary Agent"]
    Primary --> Tools["Tools + guardrails"]
    Tools --> Host["Host file I/O"]
    Tools --> VM["VM/Docker shell"]
    Primary --> Spawn["spawn_subagent / delegate"]
    Spawn --> Specialist["Specialist agents"]
```

* **Primary Agent** — one per session; user-facing.
* **Specialist agents** — spawned children with isolated sessions.
* **Guardrails** — [guardrails.md](guardrails.md)
* **VM execution** — [vm_execution.md](vm_execution.md)

---

## Technical Stack & Design Principles

* **LangGraph + LangChain:** Used as the execution graph to enable flexible cyclic agent runs (React Agent architecture).
* **Modular Frontends:** TUI (Terminal) and Desktop (GUI) share underlying state hooks implemented in `@agentbuild/client`.
* **Budget Tracking:** Enforces real-time cost tracking to prevent uncontrolled token or monetary budget overrun.
* **Extensible Plugins / MCP:** Leverages the Model Context Protocol (MCP) to seamlessly discover and connect third-party toolkits.
