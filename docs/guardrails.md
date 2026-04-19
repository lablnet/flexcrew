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
- CLI defaults to Build (`AGENTBUILD_MODE=build`)

### 2. Tool allowlist

Per-role policies in `packages/core/src/agent/roles.ts`:

- **Cowork** — no git, no code edits, no host `run_shell`
- **Research** — web + read only
- **Review** — read + search only
- **Coding** — full dev toolkit; no `delegate_to_coding`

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
AGENTBUILD_MODE=build|cowork
AGENTBUILD_PERMISSION_MODE=ask|act
```