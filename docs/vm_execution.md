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
| `vm` | `vmExecutor.ts` → injected desktop `VmBridge`, otherwise the native fallback chain |

### Desktop & CLI VM service

`HypermachineManager` distinguishes OS support from an installed command transport. OS support alone does not make a backend ready:
1. **macOS (Apple Silicon)**: Apple `Virtualization.framework` through the signed `vz-runner` (`native/hypermachine/mac/`).
2. **Windows**: a dedicated FlexCrew WSL2 distribution (`wsl.exe --import`), driven by `ManagedGuestDriver` over a private stdio channel.
3. **Linux**: QEMU accelerated by `/dev/kvm` (9p shares, VirtIO serial), also driven by `ManagedGuestDriver`. The old C `kvm-runner` was removed.
4. **Fallback**: Lima → WSL2 → Docker via `nativeVmExecutor.ts`.

All three native backends run the same guest agent (`native/hypermachine/guest/agent.py`). Host execution is never substituted for a missing native transport. Install steps per platform: [native/hypermachine/README.md](../native/hypermachine/README.md) (macOS) and [PORTABLE_RUNTIME.md](../native/hypermachine/PORTABLE_RUNTIME.md) (Linux, Windows).

On the Linux and Windows private channel each request carries an integer `id` that the guest echoes on every frame. Cancelling or timing out a command sends an in-band `{"op":"cancel"}` frame and keeps the VM; frames with a different `id` are ignored, and only a guest that does not answer within five seconds is torn down. macOS opens a fresh connection per command, so it needs no ids.

### Skill execution and workspace shares

`run_skill_script` uses the stricter `SkillVmExecutor` contract, not the general VM/Docker fallback chain. A bridge must declare `isolation: 'native-vm'` and implement `withSkillWorkspace`. The native bridge holds a serialized lease across dependency probing and script execution, with these shares:

| Host directory | Guest directory | Access |
|---|---|---|
| Selected workspace | `/mnt/flexcrew/workspace` | Read/write |
| Selected skill directory | `/mnt/flexcrew/skills/<skill-folder>` | Read-only |
| Bundle `_shared` helper directory, when present | `/mnt/flexcrew/skills/_shared` | Read-only |

Scripts, output directories, working directories, and absolute workspace/skill arguments use guest paths. Artifact collection uses the original host workspace. The lease stops the guest on completion or failure to revoke its shares before another workspace runs.

A compatible macOS runner ships a `<runner-path>.capabilities.json` descriptor containing `protocolVersion: 1`, `commandTransport: true`, and `sharedDirectories: true`. These fields describe an implemented transport; adding the descriptor does not implement one. The runner must consume the `--share` configuration, create the Unix relay passed with `--socket`, and emit `HYPERMACHINE_VM_READY` only when the guest command channel is ready. Startup is bounded to 30 seconds.

Commands cross the relay as newline-delimited JSON with `cmd`, `cwd`, `env`, `timeoutSec`, and `mounts` (tag, guest path, read-only flag). The guest transport must mount the configured tags at those guest paths before executing. Responses carry `stdout`, `stderr`, and an integer `exitCode`. Split packets are supported; closed connections, malformed responses, and timeouts fail explicitly. Legacy bridges without explicit mount support cannot execute skill scripts.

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

Docker uses `--network none` by default. Skill commands run in a fresh guest network namespace using `unshare --net` unless network access was explicitly approved; unavailable namespace isolation is a failure. No host or Docker fallback is permitted for skill scripts.

## Protected general commands

Agent shell commands and background tasks must hide registered skill directories independently
of command text or output encoding. Host execution uses sandbox-exec on macOS and bubblewrap
on Linux; missing protection fails closed. There is currently no Windows host adapter. Docker
uses private subtree masks, dropped capabilities and no-new-privileges. General native VM
commands require `runProtectedCommand`, a fresh mount/PID namespace and capability dropping
through guest `unshare`, `mount`, and `setpriv`. Legacy bridge/fallback transports without this
contract cannot execute general commands. Skill script execution keeps its separate, approved
read-only skill mounts.

Skill network access uses a separate one-time human approval. Shell allow rules, Act mode,
subagent defaults and missing approval handlers cannot grant it.

## Build and install the native runtime

Cowork shell commands and skill scripts run in an isolated guest, never on the host. FlexCrew ships the host adapters for all three desktop platforms; the guest images are built locally for now (signed release downloads are not published yet):

| Host | Runtime | Requirements |
| --- | --- | --- |
| macOS (Apple Silicon, macOS 12+) | Apple Virtualization.framework | Xcode command-line tools and Docker to build |
| Linux x64 / ARM64 | QEMU + KVM | QEMU with KVM, 9p and VirtIO serial; access to `/dev/kvm` |
| Windows x64 / ARM64 | Dedicated WSL2 distribution | Working WSL2 |

1. Build the package for your OS: macOS uses the three scripts in [native/hypermachine/README.md](../native/hypermachine/README.md); Linux and Windows use `python3 native/hypermachine/scripts/build-portable-runtime.py --platform <linux|win32> --arch <x64|arm64> --output <dir>` ([guide](../native/hypermachine/PORTABLE_RUNTIME.md)).
2. In the desktop app open **Settings → Virtual machines**, create an **OS native** environment, choose **Install local build** and select the output folder, then **Start & verify**. From the CLI: `pnpm start vm --install-local <dir> --start`.
3. Optionally run the real acceptance test: `node native/hypermachine/scripts/smoke-native.mjs`.

See [VM_CONFIGURATION.md](../VM_CONFIGURATION.md) for providers (native, Docker, Lima).
