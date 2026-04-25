# Tool Execution & Hook System

This document outlines how tools are registered, wrapped, and executed, and how the hook system integrates to provide logging, state-snapshots, and external callbacks.

## Tool Execution Flow

```mermaid
graph TD
    Graph[LangGraph Runtime] -->|1. Triggers Tool Call| WT[Wrapped Tool Invoke]
    WT -->|2. Check if Edit Tool| Snap[Capture File Edit Snapshot]
    WT -->|3. Trigger Pre-Tool Callback| HookManager[HookManager / pre-tool hook]
    WT -->|4. Trigger Host Start Hook| HostStart[onToolStart callback]
    WT -->|5. Execute Tool Logic| Orig[Original Tool.invoke]
    Orig -->|6. Return Tool Result| WT
    WT -->|7. Trigger Host End Hook| HostEnd[onToolEnd callback]
    WT -->|8. Trigger Post-Tool Callback| HookManager2[HookManager / post-tool hook]
    WT -->|9. If Edit Tool| PostEdit[HookManager / post-edit hook]
    WT -->|10. Return Result| Graph
```

---

## 1. Tool Gathering & Registration

Tools are configured dynamically inside [createAgentGraph()](../packages/core/src/agent/graph/builder.ts#L19):
* **Core Tools:** Resolved by calling `getAllTools(allowedTools, disallowedTools)` from the base tools registry.
* **Extra Tools:** Passed directly during agent instantiation (such as subagent tools).
* **MCP Tools:** Dynamically retrieved from external Model Context Protocol hosts via the `agent.mcpTools` array.
* **Orchestration Tools:** `spawn_subagent`, `delegate_to_cowork`, `delegate_to_coding`, `plan_task`.
* **Cowork Tools:** `organize_folder`, `export_deliverable` (Cowork role).

Per-role allowlists: [roles.ts](../packages/core/src/agent/roles.ts). See [guardrails.md](guardrails.md).

---

## Shell Execution Routing

**All shell-capable tools** route through a single pipeline in `packages/core/src/execution/`:

```mermaid
flowchart TD
    Tools["Shell tools"] --> CTX["toolContext.executeToolCommand()"]
    CTX --> EC["executionRouter.executeCommand()"]
    EC --> POL["commandPolicy.evaluateCommandPolicy()"]
    EC --> TIER["resolveExecutionTier(config)"]
    TIER --> HOST["hostExecutor — Build / coding"]
    TIER --> VM["vmExecutor — Cowork"]
    TIER --> DOCK["dockerExecutor — sandboxed_run override"]
```

| Tool | Used by | Tier (default) | Approval |
|------|---------|----------------|----------|
| `run_shell` | Build, test-runner | **host** (Build) / **vm** (Cowork — blocked for Cowork primary) | Build only |
| `sandboxed_run` | Cowork, test-runner | **docker** (or VM if configured) | No |
| `run_tests`, `lint`, `typecheck`, `run_project_script`, `dependency_audit` | Build, test-runner | **host** | Yes |
| `parse_diagnostics` | Build, review | **host** | Yes |

Entry points:
- [executionRouter.ts](../packages/core/src/execution/executionRouter.ts) — `executeCommand()`, policy, tier switch
- [toolContext.ts](../packages/core/src/execution/toolContext.ts) — `resolveToolAgentConfig()`, `executeToolCommand()`, `formatWorkflowCommandResult()`

| Mode / role | Default tier |
|-------------|--------------|
| Build / `coding` | `host` |
| Cowork / `cowork` | `vm` |
| `sandboxed_run` | `docker` (explicit override) |

Command policy blocks dangerous patterns before execution. See [vm_execution.md](vm_execution.md) and [guardrails.md](guardrails.md).

> **Note:** The legacy `utils/runCommand.ts` direct `spawnSync` path was removed. Workflow tools now use the same router as `run_shell`.

### Out of scope (dev & CI commands)

This routing applies **only when an agent tool runs a shell command** inside an active session. It does **not** hook into:

- `pnpm install`, `pnpm build`, `pnpm test`, or other package scripts you run in a terminal
- Git, CI workflows, or IDE-integrated task runners
- Any process started outside the LangGraph tool wrapper

Those use your normal shell environment unchanged.

---

## 2. Tool Wrapping (`createAgentGraph`)

To intercept executions without modifying the underlying tools, every tool is wrapped dynamically using `Object.create(originalTool)`. 

The wrapper overrides the `.invoke()` (and `.call()`) methods:

```typescript
const wrappedTools = tools.map((originalTool) => {
  const wrapped = Object.create(originalTool);
  wrapped.invoke = async (args: any, config: any) => {
    // Interceptions & hooks run here...
    const res = await originalTool.invoke(args, config);
    // Interceptions & hooks run here...
    return res;
  };
  wrapped.call = wrapped.invoke;
  return wrapped;
});
```

---

## 3. Hook Interceptions

During tool execution, the wrapped wrapper triggers multiple hook managers:

### A. Pre-Execution Hooks
1. **File Edit Snapshots:** If the tool is a registered edit tool (listed in `EDIT_TOOLS` in [constants.ts](../packages/core/src/agent/constants.ts)), a file snapshot is saved using `agent.editSnapshots.capture()`. This allows reversing specific edits.
2. **Hook Manager Pre-Tool:** Fires `agent.hookManager.triggerPreTool(name, args)` which runs custom script/binary hooks located in `.agentbuild/hooks/`.
3. **Host Callbacks:** Fires `agent.onToolStart(name, args)` to notify the active client frontend (TUI or Desktop) to show tool-processing status.

### B. Post-Execution Hooks
1. **Host Callbacks:** Fires `agent.onToolEnd(name, result)` to notify the frontend when a tool ends.
2. **Hook Manager Post-Tool:** Fires `agent.hookManager.triggerPostTool(name, result)` to run custom scripts after tool execution.
3. **Post-Edit Hooks:** If the tool is an edit tool, it triggers `agent.hookManager.triggerPostEdit(path)`.
