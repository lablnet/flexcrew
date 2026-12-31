# System Architecture

This document describes the high-level architecture of `flexcrew`, a modular monorepo system for building and executing agentic applications.

## Monorepo Package Structure

`flexcrew` is organized as a monorepo with shared libraries under `packages/` and deployable apps under `apps/`:

```mermaid
graph TD
    CLI[apps/cli] -->|Depends on| CORE[packages/core]
    TUI[packages/tui] -->|Depends on| CLIENT[packages/client]
    TUI -->|Depends on| CORE
    CLI -->|Depends on| CLIENT
    CLI -->|Depends on| TUI
    DESKTOP[apps/desktop] -->|Depends on| CLIENT
    DESKTOP -->|Depends on| CORE
    DESKTOP -->|Depends on| UI[packages/ui]
    WEB[apps/web] -->|Depends on| UI
    WEB -->|HTTP| SERVER[apps/server]
    UI -->|Depends on| CLIENT
    UI -->|Depends on| CORE
    CLIENT -->|Depends on| CORE
```

### Packages Overview

1. **[core](../packages/core)**:
   * The runtime engine of the agent.
   * Built on top of **LangGraph**, it coordinates tool registration, model interaction, system prompt building, history loading, checkpointer persistence, and token budget management.
   * [BaseAgent](../packages/core/src/agent/BaseAgent.ts) — core engine.
   * One class per mode extends BaseAgent: [CodingAgent](../packages/core/src/agent/CodingAgent.ts) (Code / `build`), [CoworkAgent](../packages/core/src/agent/CoworkAgent.ts), and the Chat, Design, Diagram, DataHub and Finance agents beside them.
   * Factory: [createAgent()](../packages/core/src/agent/factory.ts). See [multi_agent.md](multi_agent.md).

2. **[client](../packages/client)**:
   * React hooks and utilities to interface with the core agent runtime.
   * Decouples user interface rendering from processing logic (allowing clean separation of UI and business logic).
   * Shared by the TUI and Desktop frontends.
   * Core hook: [useAgentTurn](../packages/client/src/hooks/useAgentTurn.ts).

3. **[cli](../apps/cli)**:
   * The command-line entry point (`bin/flexcrew`).
   * Orchestrates booting up the agent and routing to print/headless mode or full interactive TUI mode.
   * Main class: [main.ts](../apps/cli/src/main.ts).

4. **[tui](../packages/tui)**:
   * Interactive Terminal User Interface built using React Ink.
   * Renders the agentic chat interface in alternative terminal screens.
   * Core component: [App.tsx](../packages/tui/src/App.tsx).

5. **[desktop](../apps/desktop)**:
   * Desktop application shell built using Electron-Vite, React, and TailwindCSS.
   * Has seven modes (**Chat**, **Cowork**, **Code**, **Design**, **Diagram**, **DataHub**, **Finance**), approvals and questions inside the conversation, and an integrated design canvas. See [desktop_modes.md](desktop_modes.md).

6. **[ui](../packages/ui)**:
   * The design system and chat components shared by the desktop and web apps. It ships TypeScript source and has no build step.

7. **[web](../apps/web)** and **[server](../apps/server)** (in progress):
   * A React web app and its Express API. The server has its own small agent loop and does not use `@flexcrew/core`. See [web-app.md](web-app.md) and [server-plan.md](server-plan.md).

---

## Multi-Agent & Execution Environments

```mermaid
flowchart LR
    User --> Mode["Agent mode"]
    Mode --> Primary["Primary Agent"]
    Primary --> Tools["Tools + guardrails"]
    Tools --> Files["Host file I/O + web + MCP"]
    Tools --> CTX["toolContext.executeToolCommand"]
    CTX --> Exec["executionRouter.executeCommand"]
    Exec --> Policy["commandPolicy"]
    Exec --> HostShell["hostExecutor"]
    Exec --> VMShell["vmExecutor"]
    Exec --> DockerShell["dockerExecutor"]
    Exec --> RemoteShell["remoteExecutor (SSH / WSL)"]
    Primary --> Spawn["spawn_subagent / delegate"]
    Spawn --> Specialist["Specialist agents"]
```

All shell-capable tools (`run_shell`, `sandboxed_run`, `run_tests`, `lint`, `typecheck`, `run_project_script`, `dependency_audit`, `parse_diagnostics`) route through `packages/core/src/execution/`. See [tool_execution.md](tool_execution.md) and [vm_execution.md](vm_execution.md).

* **Primary Agent** — one per session; user-facing.
* **Specialist agents** — spawned children with isolated sessions. See [multi_agent.md](multi_agent.md).
* **Guardrails** — [guardrails.md](guardrails.md)
* **VM execution** — [vm_execution.md](vm_execution.md)

### What this does **not** affect

The execution unification is **agent-runtime only**. It changes how the LLM invokes shell tools during a session — not how you develop or build the repo.

| Unaffected | Why |
|------------|-----|
| `pnpm install`, `pnpm build`, `pnpm test` | Standard Node/pnpm; no agent tools involved |
| `git`, IDE terminals, CI scripts | Run outside the agent graph |
| npm/pnpm scripts the **user** runs manually | Not routed through `executeCommand` |
| File read/write tools | Still use direct host filesystem APIs |

Only commands triggered by agent tools (e.g. the model calling `run_tests` or `run_shell`) go through policy + tier routing.

---

## Core Package Layout (`packages/core/src/`)

```mermaid
graph TD
    subgraph agent["agent/"]
        Factory[factory.ts]
        Roles[roles.ts]
        Graph[graph/builder.ts]
        Prompt[agent/prompt/builder.ts]
    end
    subgraph execution["execution/"]
        TC[toolContext.ts]
        ER[executionRouter.ts]
        CP[commandPolicy.ts]
        HE[hostExecutor.ts]
        VE[vmExecutor.ts]
        DE[dockerExecutor.ts]
        RE[remoteExecutor.ts]
    end
    subgraph tools["tools/"]
        Shell[shell/runShell.ts]
        Sandbox[sandbox/sandboxedRun.ts]
        Workflow[workflow/*.ts]
        FS[filesystem/]
        Orch[orchestration/]
    end
    subgraph types["types/"]
        Core[core.ts, agent.ts]
        Exec[execution.ts]
        Cowork[cowork.ts]
    end
    subgraph prompts["prompts/"]
        System[system.ts]
        RolePrompts[coding, cowork, research, review]
        ToolPrompts[tools/roles, tools/orchestration, tools/cowork]
    end
    Tools --> TC
    TC --> ER
    ER --> HE
    ER --> VE
    ER --> DE
    ER --> RE
    Factory --> Graph
    Graph --> Tools
    Prompt --> prompts
```

| Area | Responsibility |
|------|----------------|
| `agent/` | LangGraph graph, roles, lifecycle, parent context for subagents |
| `execution/` | Single shell pipeline: policy → tier → host / VM / Docker / remote machine |
| `tools/` | LangChain tool definitions; shell tools call `executeToolCommand()` |
| `types/` | Shared TypeScript contracts (`CommandResult`, `AgentConfig`, `CoworkProject`, …) |
| `prompts/` | Role and tool-description text; `prompts/tools/` holds per-tool prompt fragments |
| `services/` | Domain services, one folder each: sessions, approvals, MCP, skills, code index, Git and pull requests, worktrees, finance, DataHub, voice and more |
| `workspace/` | Project root resolution and path helpers |

Cross-package types: `packages/client/src/types/` and `apps/desktop/src/shared/types/` mirror UI-facing shapes; runtime truth lives in `@flexcrew/core`.

---

## Execution Module (`packages/core/src/execution/`)

| File | Role |
|------|------|
| `toolContext.ts` | `resolveToolAgentConfig()`, `executeToolCommand()`, `formatWorkflowCommandResult()` — shared entry for all shell tools |
| `executionRouter.ts` | `executeCommand()`, `resolveExecutionTier()`, `formatCommandResult()` |
| `commandPolicy.ts` | Blocks dangerous commands before spawn |
| `hostExecutor.ts` | `spawn` on project cwd (Build / coding default) |
| `vmExecutor.ts` | Delegates to desktop `VmBridge` when tier is `vm` |
| `dockerExecutor.ts` | `docker run --network none` for the `docker` tier |
| `remoteExecutor.ts` | Runs the command on the chat's SSH or WSL machine |
| `nativeVmExecutor.ts` | Status of the chosen VM provider (`native`, `docker`, `lima` or `auto`) and its container-backed execution |
| `protectedCommand.ts` | Wraps host commands in an operating-system sandbox that hides private skill folders |

Tier resolution: a chat on another machine → `ssh`; explicit `config.executionTier`; Cowork mode/role → `vm`; otherwise → `host`. `sandboxed_run` uses `vm` when `config.executionTier` is unset. A provider that is not available reports an error; a command never falls back to the host.

---

## Runtime Data Paths

| Scope | Path |
|-------|------|
| Global store | `~/.flexcrew/` (override: `FLEXCREW_HOME`) |
| Per-project runtime | `~/.flexcrew/projects/<project-slug>/` — sessions, checkpoints, permissions, global MCP merge |
| Project-local config | `<project>/.flexcrew/skills/`, `plugins/`, `hooks/`, `mcp.json` |
| Cowork project data | `~/.flexcrew/projects/<slug>/cowork/<id>/` |
| Cowork sessions | Session name `cowork-<projectId>` (see `types/cowork.ts`) |

---

## Technical Stack & Design Principles

* **LangGraph + LangChain:** Used as the execution graph to enable flexible cyclic agent runs (React Agent architecture).
* **Modular Frontends:** TUI (Terminal) and Desktop (GUI) share underlying state hooks implemented in `@flexcrew/client`.
* **Budget Tracking:** Enforces real-time cost tracking to prevent uncontrolled token or monetary budget overrun.
* **Extensible Plugins / MCP:** Leverages the Model Context Protocol (MCP) to seamlessly discover and connect third-party toolkits.
