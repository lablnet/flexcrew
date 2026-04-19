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

- Projects: `~/.agentbuild/projects/<slug>/cowork/<id>/`
- Schedules: `~/.agentbuild/projects/<slug>/schedules.json`
- `/schedule` slash command