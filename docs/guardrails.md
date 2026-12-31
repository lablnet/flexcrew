# Guardrails

Guardrails are **runtime policy** enforced around agents. They are not a separate agent.

## Six layers

```mermaid
flowchart TD
    User --> Mode["1. Mode / role"]
    Mode --> Tools["2. Tool allowlist"]
    Tools --> Paths["3. Path scope"]
    Paths --> Cmd["4. Command policy"]
    Cmd --> Approve["5. User approval"]
    Approve --> Exec["6. Execution tier"]
```

### 1. Mode / role

- Desktop **Code** mode → `CodingAgent`, `agentMode: build`
- Desktop **Cowork** mode → `CoworkAgent`, `agentMode: cowork`
- Chat, Design, Diagram, DataHub and Finance each have their own agent and a fixed list of tools
- CLI defaults to Build (`FLEXCREW_MODE=build`)

### 2. Tool allowlist

Per-role policies in `packages/core/src/agent/roles.ts`:

- **Cowork** — no git, no code edits, no host `run_shell` or `start_background_task`
- **Research** — web + read only
- **Explore** and **Review** — read + search only
- **Chat** — read-only tools and the web; no shell, edits or specialists
- **Coding** — full dev toolkit; no design, diagram or DataHub tools
- **Remote machines** — Code and Cowork use the server tools on saved machines only; every change and every `server_run` asks through the sensitive `server_change` approval, and machine passwords and private keys are taken out of messages before the model sees them ([Remote machines in Code and Cowork](server-agent.md))

### 3. Path scope

`Workspace` root + optional `connectedDirs` (Cowork). Files outside scope return errors. Cowork can ask for one more path, which needs approval.

### 4. Command policy

`packages/core/src/execution/commandPolicy.ts` blocks dangerous patterns (`rm -rf /`, `curl | sh`, etc.) and Cowork-specific commands (`git push`, `ssh`).
The same policy applies to newly started background commands (`start_background_task` and `run_in_background`). These are host-only, unavailable to Cowork and never fall back to the local machine from a remote or sandboxed chat.

### 5. User approval

| `permissionMode` | What happens |
|------|----------------|
| `ask` (default) | Asks before each file change and command |
| `accept-edits` | File edits, new folders and moves go ahead; commands and deletions ask |
| `plan` | File changes, commands and server changes are blocked until you approve a plan |
| `auto` | Edits go ahead; each command is checked by rules and then a safety-check model, and anything unclear asks |
| `act` | Goes ahead without asking, except for the kinds below |

- **Always asked, in every mode** (Plan blocks server changes outright): network access from the VM, connected-app actions, paths outside the workspace, launching an app, the background browser, and changes on a server. These are never remembered.
- **Act mode also asks** before deleting files and controlling desktop apps.
- `permissions.json` holds allow and deny patterns per project. A deny rule wins in every mode, and an allow rule cannot get past Plan mode.
- Background commands use the same `shell` approval as foreground commands. Taking over an already approved running command does not ask again.

The rules live in `packages/core/src/services/agent/approvalPolicy.ts`; an approval kind it does not know is treated as sensitive.

### 6. Execution tier

| Mode | Shell runs in |
|------|----------------|
| Code | Host (after approval), or the chat's SSH/WSL machine |
| Cowork | The VM provider chosen in settings; never the host |
| `sandboxed_run` | The VM, unless `executionTier` says otherwise |

See [vm_execution.md](vm_execution.md).

## Configuration

```bash
FLEXCREW_MODE=build|cowork
FLEXCREW_PERMISSION_MODE=ask|accept-edits|plan|auto|act
```
