# Multi-Agent Architecture

FlexCrew supports multiple **agent roles** coordinated by a **Primary Agent** per session. There is no separate "master agent" class — orchestration is a behavior of the Primary Agent via tools and policy.

## Terminology

| Term | Meaning |
|------|---------|
| **Primary Agent** | Session-facing agent the user talks to (`CodingAgent` or `CoworkAgent`) |
| **Specialist Agent** | Short-lived child spawned via `spawn_subagent` or delegate tools |
| **Agent Role** | Preset: prompt + tool allowlist (`coding`, `cowork`, `research`, `review`, `test-runner`) |
| **Agent Mode** | UI surface: `chat`, `cowork`, `build` (Code), `design` (desktop) or `build` / `cowork` (CLI) |

## Who decides which agent runs?

1. **User** — Desktop Chat/Cowork/Code/Design tabs, `/cowork`, `/subagent`, `FLEXCREW_MODE=cowork`
2. **Primary Agent LLM** — Chooses `spawn_subagent`, `delegate_to_cowork`, `delegate_to_coding`, `plan_task`
3. **Runtime guardrails** — Tool allowlists, command policy, execution tier (see [guardrails.md](guardrails.md))

## Roles

| Role | Class | Typical use |
|------|-------|-------------|
| `coding` | `CodingAgent` | Code, git, tests, refactors |
| `cowork` | `CoworkAgent` | Documents, files, research synthesis |
| `research` | `CoworkAgent` | Web-heavy, read-only files |
| `review` | `CodingAgent` | Read-only audit |
| `test-runner` | `CodingAgent` | Run tests/scripts only |
| `server` | `BaseAgent` | One saved remote machine: services, packages, logs, config files ([Server agent](server-agent.md)) |

## Class hierarchy

```
BaseAgent          — core engine (graph, tools, history, invoke)
├── CodingAgent    — role: coding, mode: build
├── CoworkAgent    — role: cowork, mode: cowork
└── BaseAgent      — specialists (research, review, test-runner) via factory
```

## Factory

```typescript
import { createAgent, createSubagent } from '@flexcrew/core/agent/factory.js';

const primary = createAgent({ ...config, agentMode: 'build' }); // → CodingAgent
const cowork = createAgent({ ...config, agentMode: 'cowork' }); // → CoworkAgent
const specialist = createSubagent(parent.config, 'research'); // → BaseAgent
```

Specialists get isolated `sessionName` (`sub-<id>`), `persistHistory: false`, and do not register as parent context.

## Orchestration tools

| Tool | Available on |
|------|----------------|
| `spawn_subagent({ task, role?, files? })` | Primary agents |
| `delegate_to_cowork({ task })` | Build / coding primary |
| `delegate_to_coding({ task })` | Cowork primary |
| `delegate_to_server({ machine, task })` | Code, Cowork and DataHub primary; the helper works on that machine in Ask mode |
| `plan_task({ goal })` | Primary agents |

`spawn_subagent` also takes `agent` (a custom specialist by name, in place of `role`), `run_in_background`, `isolation: "worktree"` (a Git worktree for a `coding` specialist) and `verify` (a second, read-only specialist checks the report). `message_subagent` asks a finished specialist a follow-up. Up to 4 specialists of one chat work at once, and a specialist cannot start specialists. The `explore` role (find and read, read only) joins the roles above. What the user sees is described in [Code workspace → Specialists](code-workspace.md#specialists-parts-of-a-task-done-at-the-same-time).

## Slash commands

- `/subagent <task>` — spawn specialist (coding default in Build)
- `/cowork <task>` — run Cowork specialist
- `/batch <task>` — plan + parallel specialists (max 3 concurrent)
- `/schedule` — list/add scheduled tasks (local store)

## Supervisor

Set `FLEXCREW_SUPERVISOR=true` or `supervisorEnabled: true`. Before invoke, the supervisor classifies the task and auto-delegates to the right specialist when the role differs from the Primary Agent.

## Key files

- `packages/core/src/agent/BaseAgent.ts`
- `packages/core/src/agent/CodingAgent.ts`
- `packages/core/src/agent/CoworkAgent.ts`
- `packages/core/src/agent/factory.ts`
- `packages/core/src/agent/roles.ts`
- `packages/core/src/execution/toolContext.ts` — shared shell entry for all tools
- `packages/core/src/execution/executionRouter.ts` — policy + tier routing
- `packages/core/src/tools/subagent/spawnSubagent.ts`
- `packages/core/src/tools/orchestration/`
- `packages/core/src/services/subagentRegistry.ts`