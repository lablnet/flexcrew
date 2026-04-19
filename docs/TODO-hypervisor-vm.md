# TODO: Zero-Setup Hypervisor VM (Hypermachine)

> **Status:** Planned — not started  
> **Goal:** Cowork-parity shell isolation without user-installed Docker, Lima, or WSL  
> **Reference:** Anthropic [Claude Cowork desktop architecture](https://support.claude.com/en/articles/14479288-claude-cowork-desktop-architecture-overview) (`CoworkVMService`)

Use this doc when resuming work. Current fallback chain lives in `packages/core/src/execution/nativeVmExecutor.ts` (Lima → WSL2 → Docker).

---

## Why this exists

Today Cowork-mode shell runs through:

```
VmBridge (desktop) → nativeVmExecutor → Lima | WSL2 | Docker | unavailable
```

That is **not zero-setup**. Anthropic ships a **bundled VM image + OS service** so users never install tooling. This TODO tracks building an `AgentBuildVMService` (working name: **hypermachine**) inside the desktop app.

---

## Target architecture

```mermaid
flowchart TB
    subgraph Host["Host — agent loop"]
        Agent["BaseAgent / CoworkAgent"]
        Files["File I/O in connected folders"]
        Web["web_search / read_url"]
    end

    subgraph VMService["AgentBuildVMService"]
        Lifecycle["Start / stop / health"]
        Image["Pinned Linux VM image"]
        Guest["Guest command agent"]
        Mount["Connected-folder mounts"]
        Net["Egress policy"]
    end

    Agent -->|"run_shell / sandboxed_run"| VMService
    VMService --> Guest
    Guest --> Mount
    Files -.->|"read/write on host"| Agent
```

**Split (same as Cowork):**

- File tools stay on **host** (connected folders).
- **Only shell + generated code** runs inside the VM.

---

## Phased implementation plan

### Phase H0 — Design spike (1–2 weeks)

- [ ] Document minimum guest OS image (Alpine vs Debian slim)
- [ ] Choose RPC channel: vsock vs SSH vs Unix socket to guest agent
- [ ] Define `VmBridge` contract v2 (`runCommand`, `mountPaths`, `getHealth`, `getLogs`)
- [ ] Threat model: network egress, syscall surface, mount escape
- [ ] Size budget for Electron bundle (image + service binary)

**Deliverable:** `docs/hypervisor-vm-design.md` (split from this TODO when ready)

---

### Phase H1 — macOS (Virtualization.framework)

- [ ] `packages/desktop/src/main/vm/hypermachine/mac/VmManager.swift` or Node native addon
- [ ] Ship pinned `.img` / `.iso` in app resources (or download on first Cowork launch)
- [ ] Start VM on first Cowork shell; idle shutdown after N minutes
- [ ] Guest agent: receive command + cwd, return stdout/stderr/exit code
- [ ] Bind-mount `projectRoot` + `connectedDirs` read-write into guest
- [ ] Default **no egress**; optional allowlist in `permissions.json`
- [ ] Wire `createVmBridge()` to hypermachine first, then Lima/Docker fallback
- [ ] UI: header shows `VM ready (hypervisor)` vs fallback backend

**Acceptance:** Cowork `run_shell` works on clean macOS with no Docker/Lima installed.

---

### Phase H2 — Windows (Hyper-V)

- [ ] Windows service: `AgentBuildVMService` (installer registers on MSIX/direct)
- [ ] Utility VM or WSL2-backed guest with same guest agent protocol as macOS
- [ ] Handle `VM service not running` UX (link to reinstall / start service)
- [ ] Hyper-V vs WSL2 decision doc (Store vs sideload constraints)

**Acceptance:** Cowork shell works on Windows 11 Pro+ without Docker.

---

### Phase H3 — Packaging & updates

- [ ] First-run “Setting up AgentBuild workspace” progress (image pull/extract)
- [ ] VM image version in `~/.agentbuild/vm/image-version.json`
- [ ] Delta or full image update with app releases
- [ ] Code signing for macOS notarization + Windows service binary

---

### Phase H4 — Hardening

- [ ] Fail closed: VM down → shell blocked, files/web still work (Cowork parity)
- [ ] Per-session Linux user in guest
- [ ] Command policy enforced in guest + host (`commandPolicy.ts`)
- [ ] Telemetry hooks (optional): VM start latency, command count, failures
- [ ] E2E tests: spawn VM, run `echo`, verify mount visibility

---

### Phase H5 — Deprecate optional deps

- [ ] Make Lima/Docker **opt-in dev fallback** only (`AGENTBUILD_VM_FALLBACK=docker`)
- [ ] Update `docs/vm_execution.md` and desktop onboarding copy

---

## File touch list (expected)

| Area | Path |
|------|------|
| VM bridge API | `packages/core/src/services/vmBridge.ts` |
| Router | `packages/core/src/execution/vmExecutor.ts` |
| Native fallback | `packages/core/src/execution/nativeVmExecutor.ts` |
| Desktop service | `packages/desktop/src/main/vm/hypermachine/` |
| Desktop bridge | `packages/desktop/src/main/vm/vmService.ts` |
| Cowork UI status | `packages/desktop/src/renderer/.../ChatHeader.tsx` |
| Permissions | `packages/core/src/execution/commandPolicy.ts` |

---

## Open decisions (resolve in H0)

1. **Guest agent language:** Rust static binary vs small Go vs shell+ssh?
2. **Image delivery:** bundled in app vs CDN first-boot download?
3. **Linux desktop:** support or macOS/Windows only (match Cowork)?
4. **CLI Cowork:** require desktop VM service or remote VM API?

---

## Out of scope (for now)

- Full Claude `CoworkVMService` binary compatibility
- Mobile → desktop task handoff
- Compliance API / org OTel (enterprise later)

---

## How to resume

Tell the agent:

> “Implement Phase H1 from `docs/TODO-hypervisor-vm.md`”

Or reference a specific checkbox, e.g. macOS guest agent only.

---

## Related docs

- [VM Execution](vm_execution.md) — current routing
- [Guardrails](guardrails.md) — execution tier policy
- [Desktop Modes](desktop_modes.md) — Cowork UI