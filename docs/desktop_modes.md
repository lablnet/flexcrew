# Desktop Modes

The AgentBuild desktop app supports two Primary Agent modes via the header tab selector.

## Build mode

- Primary: `CodingAgent`
- Shell: host (with approval)
- Same capabilities as CLI TUI
- Use for code, git, tests, refactors

## Cowork mode

- Primary: `CoworkAgent`
- Shell: VM/Docker isolation
- Cowork tools: `organize_folder`, `export_deliverable`
- Delegate coding work via `delegate_to_coding`
- VM status shown in header (ready / unavailable)

### Two different “folder” actions

| UI control | What it sets | Shell cwd | Agent file scope |
|------------|--------------|-----------|------------------|
| **Sidebar footer** (folder name) | **Project root** — workspace anchor, sessions store, `~/.agentbuild/projects/<slug>/` | Yes (`sandboxed_run` uses this) | Primary tree |
| **Header “+ connect folder”** | **Connected folders** — extra absolute paths for file tools | No (shell stays on project root) | Read/write via absolute paths; listed in system prompt |

On first launch without picking a folder, project root defaults to the Electron process `cwd` (often the app/monorepo dir), not your Downloads folder. Use the footer picker to set the anchor, then “+ connect folder” for additional locations.

## UI components

| Component | Purpose |
|-----------|---------|
| `ChatHeader` mode tabs | Switch Build ↔ Cowork (re-bootstraps agent) |
| `SubagentPanel` | Active specialist agents |
| `ApprovalModal` | Permission prompts |

## IPC

- `agent:set-mode` — `{ mode: 'build' | 'cowork' }`
- State includes `agentMode`, `role`, `subagents`, `vmStatus`

## Cowork projects & schedules

- Each Cowork project gets its own agent session: `cowork-<projectId>` (helpers in `packages/core/src/types/cowork.ts`)
- Project data: `~/.agentbuild/projects/<slug>/cowork/<id>/`
- Selecting a project in the sidebar re-bootstraps the agent with that session (IPC: `agent:select-cowork-project`)
- Schedules: `~/.agentbuild/projects/<slug>/schedules.json`
- `/schedule` slash command