# Windows and Linux native runtimes

The Windows and Linux adapters use the same Linux guest agent and execution policy as the macOS runtime. Commands never fall back to the host shell. Docker is used to **build packages only**; it is not required to run an installed native package.

| Host | Native runtime | Required host software |
| --- | --- | --- |
| Linux x64 | QEMU device emulation accelerated by KVM | QEMU with KVM, 9p and VirtIO serial; read/write access to `/dev/kvm` |
| Linux ARM64 | QEMU ARM `virt` machine accelerated by KVM | `qemu-system-aarch64` with the same features and KVM access |
| Windows x64 / ARM64 | Dedicated FlexCrew WSL2 distribution | Working WSL2, matching host/guest architecture |

These are implementations with unit/protocol coverage. A successful real acceptance run on each target OS/architecture is still required before a release is described as verified. This repository's macOS execution environment cannot validate KVM or WSL2 boots.

## 1. Install host prerequisites

### Linux (Ubuntu / Debian example)

For x64:

```sh
sudo apt-get update
sudo apt-get install qemu-system-x86 qemu-utils
sudo usermod -aG kvm "$USER"
```

For ARM64, install `qemu-system-arm` instead of `qemu-system-x86`. Log out and back in after changing groups. Confirm access from your normal user account:

```sh
test -r /dev/kvm && test -w /dev/kvm
qemu-system-x86_64 -accel help
qemu-system-x86_64 -device help
```

Use `qemu-system-aarch64` for ARM64. The output must include `kvm`, `virtio-9p-pci` and `virtserialport`. FlexCrew never silently selects software emulation. In Settings, **Linux QEMU binary** can point to a compatible custom QEMU executable. The existing `FLEXCREW_VM_KVM_RUNNER` CLI variable now selects that binary; the old incomplete C launcher and its Makefile were removed.

Do not run FlexCrew as root to work around missing KVM permissions. On other Linux distributions, use their QEMU packages and KVM access policy. Inside another VM, the host must expose hardware virtualization.

### Windows

In an administrator PowerShell, enable WSL without installing an unrelated distribution:

```powershell
wsl --install --no-distribution
```

Restart Windows if requested. Then check/update WSL:

```powershell
wsl --update
wsl --status
```

FlexCrew imports its own package using `--version 2`. It never adopts your Ubuntu/Debian distribution or changes the global `.wslconfig`. WSL2's utility VM resource limits remain Windows-managed; per-command cgroups enforce the guest's process, memory and CPU limits.

## 2. Build or obtain a matching local package

Use Python 3 and a running Docker Linux builder. A developer can build these packages on macOS, Linux, Windows, or the manual CI workflow. End users can receive the resulting folder without installing Docker.

From the repository root, choose one target:

```sh
# Linux x64
python3 native/hypermachine/scripts/build-portable-runtime.py --platform linux --arch x64 --version local-dev --output native/hypermachine/images/linux-x64

# Linux ARM64
python3 native/hypermachine/scripts/build-portable-runtime.py --platform linux --arch arm64 --version local-dev --output native/hypermachine/images/linux-arm64

# Windows x64 (WSL2 root filesystem)
python3 native/hypermachine/scripts/build-portable-runtime.py --platform win32 --arch x64 --version local-dev --output native/hypermachine/images/windows-x64

# Windows ARM64
python3 native/hypermachine/scripts/build-portable-runtime.py --platform win32 --arch arm64 --version local-dev --output native/hypermachine/images/windows-arm64
```

In Windows PowerShell, use `py -3` in place of `python3` when that is how Python is installed. Cross-architecture Docker builds require the builder's corresponding emulation support; the CI workflow uses architecture-matched Linux builders.

Linux packages contain `kernel`, `initrd.gz` and `runtime-manifest.json`. Windows packages contain `rootfs.tar` and `runtime-manifest.json`. The manifests contain platform/architecture, version, sizes and SHA-256 digests. Never mix files from different builds.

`.github/workflows/build-portable-vm.yml` builds all four packages as downloadable workflow artifacts with build-provenance attestations (check one with `gh attestation verify <file> --repo <owner>/<repo>`). It does not publish unsigned runtime releases. Real KVM/WSL tests are separate opt-in jobs on dedicated `flexcrew-native-vm` runners. Published remote Linux/Windows downloads remain disabled until a publisher-verification/distribution mechanism is provided. **Install local build** is an explicit trust decision for the selected build, not a publisher signature check.

## 3. Install and start in FlexCrew

Copy the complete target package folder to the matching target OS, then:

1. Open **Settings → Virtual machines**.
2. Create/select an **OS native** environment and choose **Save & use environment**.
3. Choose **Install local build** and select the folder containing `runtime-manifest.json`.
4. Choose **Start & verify**.

Linux installs immutable kernel/initramfs versions. Windows additionally imports a new `FlexCrew-<UUID>` WSL2 distribution in the user's private FlexCrew runtime directory and verifies its configuration. Installation failures leave the previous active pointer intact. Each Windows update creates a separate managed distribution; existing user distributions are never overwritten or terminated. After a new version is activated, FlexCrew removes the superseded runtime versions it installed earlier and unregisters their `FlexCrew-<UUID>` distributions (only names matching that exact pattern, never other distributions). Do not install an update while a guest from the previous version is still running. A crashed installer's lock is reclaimed automatically; a concurrent install is rejected.

A CLI alternative, after building the app packages, is:

```sh
pnpm start vm --install-local /absolute/path/to/package --start
```

On Windows, replace the path with the actual package directory. `--start` performs verification and then stops the guest. Do not run these runtime actions with `sudo`.

There is no Windows QEMU or Docker runtime dependency. There is no SSH server, shared password, forwarded guest TCP port, or unrestricted home/drive sharing.

## 4. Run real acceptance tests

Build core, then test an already installed runtime on its target OS:

```sh
pnpm --filter @flexcrew/core build
node native/hypermachine/scripts/smoke-native.mjs
```

Explicitly opt into guest internet testing:

```sh
node native/hypermachine/scripts/smoke-native.mjs --with-network
```

The test boots the real guest, executes a skill, creates text/DOCX files, verifies RW workspace and RO skill/system paths, checks an unshared path, enforces timeout/cancellation/output bounds, and verifies recovery. The internet option additionally tests DNS/TLS/HTTPS against `https://example.com`, online guest teardown, and a subsequent offline command.

Use a separate `FLEXCREW_HOME` plus `--install-local <package>` for isolated CI/development tests. A WSL installation registers a distribution with Windows: removing its folder alone is not an uninstall. Stop it first; if you deliberately remove a test installation, unregister only its exact `FlexCrew-<UUID>` distribution with `wsl --unregister <exact-name>`. That deletes the selected distribution's private filesystem. Do not unregister other distributions. The CI workflow cleans up only distributions it creates in its temporary test directory.

## Transport, mounts and network boundaries

- Linux uses a private inherited stdio channel to a named VirtIO serial port. QEMU exports only selected directories through 9p. Read-only skill exports are enforced at QEMU and guest mount layers. No listening host socket is needed.
- Windows launches the agent in private PID/mount/IPC/UTS namespaces. The packaged `wsl.conf` disables automatic drive/fstab mounts and Windows executable interoperability. Bootstrap replaces inherited host-integration mounts and exposes only specifically requested local drive-letter directories via DrvFS. UNC paths are unsupported.
- The agent proves filesystem type, source and read/write mode from kernel mount information. Requests cannot alter mounts within a boot. Private/protected skill trees nested in a workspace remain masked.
- Offline Linux boots have no NIC. Offline WSL agents start in a separate network namespace. The command helper independently isolates offline commands before dropping capabilities. Online Linux uses QEMU user NAT; online WSL uses its WSL2 network. Neither option is a public-internet-only firewall: approved networking can reach host/LAN services.
- Commands run with no capabilities, no privilege escalation, private mount/PID namespaces, read-only system mounts, bounded output, per-command cgroups, and a seccomp socket-family policy that blocks hypervisor/host control transports such as AF_VSOCK. The privileged control agent remains outside the command cgroup.
- A cancelled/timed-out process channel is discarded so late frames cannot impersonate a subsequent command. Linux stops QEMU; Windows also terminates only the owned WSL distribution. Online guests stop after each approved operation. Workspace files persist; guest temporary state is disposable.
- WSL2 shares Microsoft's WSL utility VM/kernel with other WSL2 distributions; it is not a separate hardware VM per environment. Namespace and mount restrictions are applied inside the dedicated distribution. A verified startup handshake does not replace adversarial testing of that boundary.

## Lifecycle ownership and maintenance

`ManagedGuestDriver` owns guest state and verified startup/shutdown. `NativeGuestPlatform` implementations own Linux/Windows launch policy, `NativeProcessHost` provides the injected OS boundary, and `GuestProcessTransport` serializes the private RPC channel. Health polling coordinates with the manager's VM lease so it cannot interfere with commands or mount changes.

`PortableRuntimeStore` reads/checks artifacts. `PortableRuntimeInstaller` stages and atomically activates packages through an injected filesystem boundary; `WslRuntimeProvisioner` owns distribution registration/teardown. A failed stop retains resource identity and permits retry; **Stop** remains available in an error state. New starts cannot bypass failed cleanup. Installer rollback failures retain the staged distribution/files and report the exact managed identity rather than silently discarding cleanup information.
