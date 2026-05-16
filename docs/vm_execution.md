# VM Execution

FlexCrew mirrors Claude Cowork's **split execution model**:

- **Agent loop (native)** — file I/O, web tools, MCP on the host
- **Shell/code (isolated)** — routed through VM/Docker in Cowork mode

## ExecutionRouter

All shell execution — including workflow tools (`run_tests`, `lint`, `typecheck`, etc.) — goes through:

1. `packages/core/src/execution/toolContext.ts` — `executeToolCommand()` (resolves agent config from parent context)
2. `packages/core/src/execution/executionRouter.ts` — `executeCommand()` (policy + tier routing)

```typescript
resolveExecutionTier(config):
  config.executionTier override → use as-is
  cowork mode / cowork role    → 'vm'
  build / coding               → 'host'
```

`sandboxed_run` passes `executionTier: 'docker'` when unset.

## Backends

| Tier | Implementation |
|------|----------------|
| `host` | `hostExecutor.ts` — project cwd |
| `docker` | `dockerExecutor.ts` — `docker run --network none` |
| `vm` | `vmExecutor.ts` → desktop `VmBridge` → Docker (v1) |

### Desktop & CLI VM service

`HypermachineManager` and `VmBridge` provide zero-setup OS-native hypervisors:
1. **macOS**: Apple `Virtualization.framework` (`native/hypermachine/mac/vz-runner`)
2. **Windows**: Native Hyper-V / distroless WSL2 (`wsl.exe --import`)
3. **Linux**: Direct `/dev/kvm` (`native/hypermachine/linux/kvm-runner`)
4. **Fallback**: Lima → WSL2 → Docker via `nativeVmExecutor.ts`.

### VM unavailable

Cowork mode returns:

```
[VM UNAVAILABLE] Cowork shell requires VM or Docker. Start Docker or use Build mode.
```

File and web tools continue to work (same as Claude Cowork when VM is down).

## Tools affected

| Tool | Cowork primary | Build / coding |
|------|----------------|----------------|
| `run_shell` | Disallowed (use `sandboxed_run`) | Host |
| `sandboxed_run` | VM → Lima/WSL2/Docker chain | Docker default |
| `run_tests`, `lint`, `typecheck`, `run_project_script`, `dependency_audit` | Disallowed | Host |
| `parse_diagnostics` | Allowed (review subagent) | Host |

All of the above call `executeToolCommand()` → `executeCommand()`.

## Network

Docker/VM containers run with `--network none` by default.