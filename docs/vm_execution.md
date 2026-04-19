# VM Execution

AgentBuild mirrors Claude Cowork's **split execution model**:

- **Agent loop (native)** — file I/O, web tools, MCP on the host
- **Shell/code (isolated)** — routed through VM/Docker in Cowork mode

## ExecutionRouter

All shell execution goes through `packages/core/src/execution/executionRouter.ts`:

```typescript
resolveExecutionTier(config):
  cowork mode → 'vm'
  build mode  → 'host'
  sandboxed_run → 'docker'
```

## Backends

| Tier | Implementation |
|------|----------------|
| `host` | `hostExecutor.ts` — project cwd |
| `docker` | `dockerExecutor.ts` — `docker run --network none` |
| `vm` | `vmExecutor.ts` → desktop `VmBridge` → Docker (v1) |

### Desktop VM service

`packages/desktop/src/main/vm/vmService.ts` registers a `VmBridge` at agent init. Current chain: **Lima → WSL2 → Docker** via `nativeVmExecutor.ts`.

**Planned:** zero-setup bundled hypervisor VM — see **[TODO-hypervisor-vm.md](TODO-hypervisor-vm.md)**.

### VM unavailable

Cowork mode returns:

```
[VM UNAVAILABLE] Cowork shell requires VM or Docker. Start Docker or use Build mode.
```

File and web tools continue to work (same as Claude Cowork when VM is down).

## Tools affected

- `run_shell` — routes via ExecutionRouter; blocked on host for Cowork primary
- `sandboxed_run` — always prefers Docker

## Network

Docker/VM containers run with `--network none` by default.