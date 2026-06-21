# Native VM runtimes

| Host | Runtime | Build | Install |
| --- | --- | --- | --- |
| macOS (Apple Silicon) | Virtualization.framework + signed `vz-runner` | `build-rootfs.sh`, `build-mac-runner.sh`, `package-runtime.py` (below) | Settings → Virtual machines → **Install local build**, or `pnpm start vm --install-local <dir> --start` |
| Linux x64 / ARM64 | QEMU + KVM | `build-portable-runtime.py --platform linux` | same, see [PORTABLE_RUNTIME.md](PORTABLE_RUNTIME.md) |
| Windows x64 / ARM64 | Dedicated WSL2 distribution | `build-portable-runtime.py --platform win32` | same, see [PORTABLE_RUNTIME.md](PORTABLE_RUNTIME.md) |

For **Windows WSL2 and Linux KVM**, follow [the platform setup, build, installation and acceptance guide](PORTABLE_RUNTIME.md). The macOS instructions below use Apple Virtualization.framework.

## macOS ARM64 runtime

This runtime uses Apple's Virtualization.framework directly. It boots a Linux kernel plus a complete initramfs; it does not execute agent commands on macOS, invoke Docker at runtime, or share a user's home directory.

## Build a development runtime

Requirements: an Apple Silicon Mac with macOS 12+, Xcode command-line tools, Python 3, and a running ARM64-capable Docker builder. Docker is a **build dependency**, not a native runtime dependency.

From the repository root:

```sh
bash native/hypermachine/scripts/build-rootfs.sh
bash native/hypermachine/scripts/build-mac-runner.sh
python3 native/hypermachine/scripts/package-runtime.py native/hypermachine/images --version local-dev
pnpm --filter @flexcrew/core build
```

The output folder contains `vmlinux-aarch64`, `initrd-aarch64.gz`, `vz-runner`, its capability descriptor, the runtime manifest, and the guest package inventory. The default development runner is ad-hoc signed with Apple's virtualization entitlement. Guest hashes are compiled into that signed runner: rebuilding the guest requires rebuilding and signing the runner again.

In Settings → Virtual machines, save and activate an OS-native environment, choose **Install local build**, select `native/hypermachine/images`, then **Start & verify**. The guest is not reported as running until its agent has acknowledged the exact VirtIO-FS mounts.

## Real execution acceptance test

Run against a separate, temporary FlexCrew data directory to avoid replacing an existing installation:

```sh
FLEXCREW_HOME="$(mktemp -d /tmp/flexcrew-native-smoke.XXXXXX)"
export FLEXCREW_HOME
node native/hypermachine/scripts/smoke-native.mjs --install-local "$PWD/native/hypermachine/images"
```

The smoke test has no mocked transport. It must boot an actual ARM64 Linux guest, run a skill through `SkillRunner`, create text and DOCX artifacts, write into the selected workspace, reject writes to the skill and guest system, hide an unshared host file, expose no external network device, enforce a timeout and output limit, and recover after user cancellation. It stops the guest and removes its fixture workspace. The temporary `FLEXCREW_HOME` remains available for inspection; remove it when finished.

Compile checks, unit tests and an installed capability descriptor do not substitute for this test. Do not publish a runtime without a successful real smoke run.

## Isolation and command lifecycle

- A private mode-0700 boot directory contains the launch configuration and a mode-0600 Unix relay socket.
- The Swift relay forwards bounded bytes to guest vsock port 52. It has no shell execution path and enforces connection and byte limits.
- The guest accepts only host-CID vsock connections. Bootstrap validates share tags, paths and modes; command requests cannot change them.
- The workspace is shared read/write, the selected skill and its helpers read-only. Private skill trees nested in the workspace are masked before commands run. Filesystem roots, home directories and their ancestors cannot be shared.
- Each command has a private PID/mount namespace, a read-only guest system, no capabilities, no privilege escalation, and a cgroup capped at 128 processes, 1 GiB memory and two CPU cores. The privileged agent stays outside the command cgroup.
- The VM has no virtual network adapter by default. An explicitly approved online command gets a temporary NAT-enabled boot; the VM stops afterward.
- Command duration is capped at one hour and raw output at 4 MiB. Cancellation or a disconnected host kills the command namespace/process group; cgroup cleanup handles escaped descendants.
- VM leases serialize mount configuration. Skill leases stop the VM afterward so workspace shares do not outlive their operation. App shutdown cancels native commands and terminates the runner.

The baseline guest includes Python, Node/npm, shell utilities, fonts, Pillow, openpyxl, python-docx and python-pptx. Additional renderers such as LibreOffice are not included; skill diagnostics must report missing dependencies rather than installing or executing them on the host.

## Signed release workflow

`.github/workflows/build-vm-images.yml` builds the guest on Linux ARM64, then compiles and signs the matching macOS runner. Normal builds use development signatures and upload artifacts only. Publishing additionally requires Developer ID signing, notarization and the real VM smoke test on a dedicated runner.

Configure these GitHub Actions secrets:

| Secret | Purpose |
| --- | --- |
| `MACOS_SIGNING_CERTIFICATE_BASE64` | Base64 Developer ID Application P12 |
| `MACOS_SIGNING_CERTIFICATE_PASSWORD` | P12 password |
| `MACOS_KEYCHAIN_PASSWORD` | Temporary CI keychain password |
| `MACOS_SIGNING_IDENTITY` | Developer ID Application signing identity |
| `APPLE_ID` | Apple notarization account |
| `APPLE_APP_PASSWORD` | App-specific notarization password |
| `APPLE_TEAM_ID` | Apple developer team |

The real-test runner must have labels `self-hosted`, `macOS`, `ARM64`, `flexcrew-native-vm`, working Apple virtualization, and Node 22+ with pnpm/Corepack. Hosted macOS builders are not assumed to support nested virtualization. Publication waits for the real-test job; a missing test runner does not silently bypass it.

## Installer trust and failure behavior

Release artifacts built by the workflows carry build-provenance attestations; check a downloaded file with `gh attestation verify <file> --repo <owner>/<repo>`. Share tags are limited to 31 characters and guest paths must be normalised absolute paths: the rules live in the TypeScript host policy, the Python agent and the Swift runner and are pinned by `tests/share-vectors.json`. Installers hold a lock (a crashed installer's lock is reclaimed) and remove superseded runtime versions after a successful activation. Outside a signed FlexCrew app, such as the CLI, set `FLEXCREW_VM_SIGNING_TEAM_ID` to the trusted Apple team before installing a release runtime.

The installer downloads an allowlisted set of files over HTTPS into a private staging directory, checks sizes and SHA-256 values, verifies the runner's Apple signature and entitlement, checks its publisher against the signed app's team (or a user-configured trusted team), and requires Gatekeeper acceptance. The runner additionally verifies the guest hashes compiled into its signed code. Only then is an atomic installation pointer replaced. A failed or cancelled download leaves the previous installation intact.

**Install local build** is an explicit developer action and permits an ad-hoc signature; it still checks all hashes, the entitlement and the guest identity. It never silently falls back from a failed release install to a local unsigned executable.

Older tar-only images and capability files are insufficient and are not treated as installed native runtimes. Linux KVM and Windows WSL2 use separate platform packages documented in [PORTABLE_RUNTIME.md](PORTABLE_RUNTIME.md). Intel Mac native support is not included.

## Optional internet execution

The runtime defaults to no network device. A host-approved command can request an Apple NAT NIC; the guest completes DHCP/DNS setup before reporting ready. An online command gets a fresh boot and the VM is stopped afterward. Offline commands also receive a separate Linux network namespace before capabilities are dropped.

Rebuild **both** `build-rootfs.sh` and `build-mac-runner.sh`, package, and reinstall to upgrade an existing offline-only runtime. The runner descriptor retains `network: false` as its default and advertises `networkModes: ["off", "nat"]`. Startup verifies that the guest reports the requested network mode, in addition to the exact mounts.

`node native/hypermachine/scripts/smoke-native.mjs --with-network` opts into an actual guest HTTPS test and verifies that a subsequent offline command sees no external NIC. See [VM_CONFIGURATION.md](../../VM_CONFIGURATION.md#internet-access) for the support matrix and full upgrade commands. Windows/Linux native adapters use the same agent over private process transports; see [their guide](PORTABLE_RUNTIME.md) for prerequisites and target-host acceptance checks.
