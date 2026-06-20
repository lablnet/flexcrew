# Execution providers

In desktop Settings → Virtual machines, create and manage named environments. Each environment has its own provider, variables, image and runner configuration. Select an environment to edit it; **Save changes** persists the drafts, and **Save & use environment** also activates the selected environment for subsequent VM operations. Configuration changes are blocked while a task is running.

You can create, duplicate, rename, and delete environments. Activate a different environment before deleting the active one. Deletion only removes the saved profile; it does not delete a Lima instance, container image, workspace or VM disk. Existing single-provider settings appear as **Default environment** without an implicit write or loss of configuration.

Select an execution provider in each environment:

| Provider | Behavior |
| --- | --- |
| `native` (default) | FlexCrew's OS hypervisor adapter: Virtualization.framework on macOS, KVM on Linux, WSL2 on Windows. Requires a working runner, guest command transport, boot image and verified workspace mounts. |
| `docker` | General commands run in temporary Docker containers. |
| `lima` | General commands run in Docker containers inside the configured Lima VM. Requires `limactl`, a running instance with Docker, and workspace sharing. |
| `auto` | Tries verified native transport, then Docker, then Lima. Explicit selections never silently switch to another provider. |

The chat header refreshes every five seconds and after saving settings. A responding Docker daemon shows a green **VM: Docker** badge. A stopped or inaccessible selected provider shows **VM Offline**; hover for the reason. This reports transport availability, not verification that an image contains every dependency required by a task.

Docker/Lima commands mount only the selected workspace at `/app`, mask protected skill directories within it, disable container networking by default, drop capabilities, and prevent privilege escalation. They do not mount the Docker socket into the command container. Lima's outer VM can still have networking; the command's network boundary is the container.

Skill scripts retain their stricter native VM requirement. Selecting Docker or Lima does **not** enable skill script execution or imply verified native skill mounts. The macOS ARM64 native runtime has a separate installation step; see [native runtime build and release instructions](native/hypermachine/README.md). OS-native profiles do not install images automatically.

## Native runtime installation

For OS-native environments, the dedicated page provides **Install native runtime**, **Install local build**, **Start & verify**, and **Stop**, with download progress and error reporting. Save and activate the environment first so its release URL and trusted signing team are applied. Release downloads require published signed artifacts; local development builds can be installed from the build output folder.

An installed runtime is distinct from a running guest. The green native status requires a successful guest/mount handshake, and live status polling checks the guest response. Skill leases stop their guest afterward to revoke host mounts.

For local builds and release prerequisites, follow [native/hypermachine/README.md](native/hypermachine/README.md).

## Custom configuration

Settings include a container image, Lima instance, native KVM/macOS runner paths, native image release URL, and guest environment variables. A custom native runner must implement the existing guest command and workspace mount protocol; pointing at an arbitrary executable does not make it ready. A custom container image must contain `sh` and the tools your commands require.

Guest environment variables use one `NAME=value` entry per line. They are passed to the selected guest (native VM or Docker/Lima container), never installed into the host environment. They are stored as plain text: use them for non-secret configuration. Native runner paths use dedicated fields; guest variables are carried in the guest command protocol.

Desktop uses saved settings. CLI accepts the following environment variables:

| Variable | Default / format |
| --- | --- |
| `FLEXCREW_VM_PROVIDER` | `native`, `docker`, `lima`, or `auto` |
| `FLEXCREW_VM_DOCKER_IMAGE` | `node:20-alpine` |
| `FLEXCREW_VM_LIMA_INSTANCE` | `flexcrew` |
| `FLEXCREW_VM_ENVIRONMENT` | JSON array, e.g. `["LANG=C.UTF-8","EXAMPLE=value"]` |
| `FLEXCREW_VM_KVM_RUNNER` | Custom Linux QEMU executable path (KVM + 9p + VirtIO serial) |
| `FLEXCREW_VM_VZ_RUNNER` | Custom macOS runner path |
| `FLEXCREW_VM_RELEASE_URL` | Native image release URL |

## Lima setup

Create a dedicated instance using Lima's Docker template:

```sh
limactl create --name=flexcrew template:docker
limactl edit flexcrew
```

In that instance's configuration, restrict host mounts to the intended workspace and make it writable, for example:

```yaml
mounts:
  - location: /absolute/path/to/workspace
    writable: true
```

Start and check the instance:

```sh
limactl start flexcrew
limactl shell flexcrew docker info
```

Select `lima` in FlexCrew and enter `flexcrew` as its instance. The workspace must exist at the same absolute path inside the VM because guest Docker resolves bind sources there. FlexCrew does not automatically start, modify, or broaden mounts on existing Lima VMs.

Reference: [Lima usage](https://lima-vm.io/docs/usage/), [shell command](https://lima-vm.io/docs/reference/limactl_shell/), and [Docker template](https://github.com/lima-vm/lima/blob/master/templates/docker.yaml).

## Internet access

`run_shell` accepts `network: true`. FlexCrew asks for explicit **Allow once** approval before executing it. The existing `skill_network` permission category also covers VM shell networking; automatic shell approval, Act mode and subagent auto-approval do not grant it. Networked skills still require `network: true` in their metadata and a human approval for each run.

| Adapter | Internet implementation | Current limitation |
| --- | --- | --- |
| macOS ARM64 native | Apple NAT virtual NIC, guest DHCP/DNS; booted only for the approved command | Requires rebuilding both the guest image and runner, then reinstalling |
| Docker on Windows/macOS/Linux | Per-command `bridge` network after approval; otherwise `none` | Requires a working Docker engine; native-only skill scripts remain unavailable |
| Lima | Same per-command Docker network policy inside the selected instance | Requires working guest Docker and configured workspace mounts |
| Windows WSL2 native | Dedicated imported distribution, explicit verified DrvFS shares, private stdio transport and namespaces | Requires a matching local package and WSL2; target-host acceptance testing is required |
| Linux KVM native | QEMU/KVM, explicit verified 9p shares, private VirtIO serial transport, per-operation user NAT | Requires QEMU/KVM permissions and a matching local package; target-host acceptance testing is required |

Approval enables normal outbound networking, which may also reach host/LAN services. It is not a domain allowlist or a public-internet-only firewall. Host networking and bridged access to the physical adapter are not used. Offline native commands get a new network namespace before capabilities are dropped. The native manager terminates an online guest after the command, including errors and cancellation, so permission does not leak into later commands. Temporary guest files are lost on that restart; workspace files persist.

To upgrade a local macOS runtime, run from the repository root:

```sh
sudo bash native/hypermachine/scripts/build-rootfs.sh
sudo bash native/hypermachine/scripts/build-mac-runner.sh
sudo python3 native/hypermachine/scripts/package-runtime.py native/hypermachine/images --version local-dev-network
```

In Settings → Virtual machines, stop the old runtime, select **Install local build**, choose `native/hypermachine/images`, then **Start & verify**. Starting from Settings remains offline. A network request is made only when a command asks for it and approval is granted. Old installed runtimes continue to support offline execution and reject online requests with an upgrade message.

After building core, run the real native test with an explicit internet opt-in:

```sh
pnpm --filter @flexcrew/core build
node native/hypermachine/scripts/smoke-native.mjs --with-network
```

This verifies DNS, TLS and HTTPS from the guest, then confirms the following command is offline. It uses `https://example.com` and fails when the host network or that endpoint is unavailable. Run the same smoke test on Windows/Linux to validate those native adapters. See [Windows and Linux native runtime instructions](native/hypermachine/PORTABLE_RUNTIME.md) for exact prerequisites and package build/install commands.
