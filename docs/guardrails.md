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

- Desktop **Build** tab → `CodingAgent`, `agentMode: build`
- Desktop **Cowork** tab → `CoworkAgent`, `agentMode: cowork`
- CLI defaults to Build (`FLEXCREW_MODE=build`)

### 2. Tool allowlist

Per-role policies in `packages/core/src/agent/roles.ts`:

- **Cowork** — no git, no code edits, no host `run_shell`
- **Research** — web + read only
- **Review** — read + search only
- **Coding** — full dev toolkit; no `delegate_to_coding`
- **Remote machines** — Code and Cowork use the server tools on saved machines only; every change and every `server_run` asks through the sensitive `server_change` approval, and machine passwords and private keys are taken out of messages before the model sees them ([Remote machines in Code and Cowork](server-agent.md))

### 3. Path scope

`Workspace` root + optional `connectedDirs` (Cowork). Files outside scope return errors.

### 4. Command policy

`packages/core/src/execution/commandPolicy.ts` blocks dangerous patterns (`rm -rf /`, `curl | sh`, etc.) and Cowork-specific commands (`git push`, `ssh`).

### 5. User approval

- `permissionMode: ask` — approval modal for shell/edits (default)
- `permissionMode: act` — auto-approve except `file_delete`
- `permissions.json` allow/deny patterns per project

### 6. Execution tier

| Mode | Shell runs in |
|------|----------------|
| Build | Host (after approval) |
| Cowork | VM (Docker fallback on desktop) |
| `sandboxed_run` | Docker |

See [vm_execution.md](vm_execution.md).

## Configuration

```bash
FLEXCREW_MODE=build|cowork
FLEXCREW_PERMISSION_MODE=ask|act
```