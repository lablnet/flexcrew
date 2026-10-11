# Server agent

Status: built on `feat/server-agent`. Written 2026-12-02.

## What it is for

The Server agent looks after one of your remote machines (a VPS or server over SSH, or a WSL
distribution). You pick a saved machine and ask things like "why is nginx returning 502", "install
PostgreSQL 16 and open it only to localhost", "what is filling the disk" or "tell me when the API
logs an out of memory error". It reads what it needs on the machine, explains what it found, and
changes things only after you approve each change.

It is not meant as any of the following.

- A Code chat on a machine. A Code chat on a machine (`docs/remote-sessions.md`) works on a project
  folder there. The Server agent works on the machine itself: services, packages, logs and config
  files under `/etc`.
- A terminal. The terminal and "Open shell" stay as they are.
- A fleet tool. One chat works on one machine. Several machines are several chats.

## Using it

- **Start a Server chat.** In the chat list, switch the mode menu to **Server** (or "Switch to Server"
  in the command palette). A new Server chat shows your saved machines. Choose **Start chat** on one.
  FlexCrew reads your home folder there (one command) and the chat works on that machine from then
  on. **Add a machine…** opens the Remote machines dialog, which also has a **Server chat** button
  on every machine.
- **The chat list** groups Server chats by machine.
- **Approvals.** Reading never asks. Every change asks, every time, with the machine's name and the
  exact command, also in Act mode: restarting or stopping a service, installing or removing a
  package, changing a file (you see the difference first), adding or removing a log watch. These
  approvals are never remembered and the Desktop Crew cannot answer them. Any other command the
  agent runs asks too: a Server chat always works in Ask mode, whatever mode Settings chooses, and
  no "always allow commands" setting applies to it. Plan mode blocks commands and changes. The
  output of those commands is masked and marked as text from the machine, like the tools' own.
- **Files** it changes keep their owner and mode, and the previous version is kept in
  `~/.flexcrew-backups/` on the machine (named after the file's path and the time). Not beside the
  file, because services such as nginx load every file in their config folders. Private keys and password files are never read. Values that look
  like passwords or tokens are shown to the agent as `[hidden]`, and edits are applied to the real
  file, so those values stay as they are.
- **Root.** The agent tries without sudo first and asks for sudo only when a command lacks rights.
  It always uses `sudo -n`, which never asks for a password. If your sudo needs one, the agent tells
  you to run that step in your own terminal. FlexCrew never types or stores a sudo password.
- **Log watches.** Ask "tell me when nginx logs an error" and the agent proposes a watch (a service's
  journal or a log file, a few phrases, an interval from 5 minutes to a day). After you approve, the
  app checks only the new lines at that interval while it is open, without using the model, and
  shows a notification when a line contains one of the phrases. The **Log watches** button in a
  Server chat's header (or "Log watches and alerts…" in the palette, or a click on the
  notification) lists watches and alerts. Pause, resume or remove a watch there. **Look into it**
  opens a new Server chat on that machine with the alert in the message box. Nothing is sent until
  you send it.
- **From other chats.** Code, Cowork and DataHub chats can hand a task on a saved machine to the
  Server agent (`delegate_to_server`). You approve the hand-off (unless the chat is in Act mode), and
  the Server helper always works in Ask mode, so it asks before every command and every change there.

## What it needs on the machine

- SSH access with a key, the SSH agent or a saved password (as for remote chats).
- Linux with systemd for services and journald. Without systemd the agent says so and uses the
  machine's own tools through approved shell commands.
- One of apt, dnf, yum, apk, pacman or zypper for packages.

## Design

| Question | Decision | Why |
|---|---|---|
| Where it lives | A fourth chat mode (`server`, `server-*` chats) next to Chat, Cowork and Code, and a `server` role other agents can delegate to | Server work is a conversation, and delegation lets a Code chat ask "deploy this and check the service came up" |
| Which machine | Bound when the chat starts and copied into `remote-chats.json`, like a remote Code chat, so editing or removing the saved entry never moves the chat | Same rule as remote chats |
| Working folder | The user's home on the machine (`cd ~ && pwd -P`). `/` is refused | `config.remote` needs a folder |
| Files outside home | Only through `server_read_file` and `server_write_file` (absolute paths, secret rules, backups) | Config files get backups, diffs and masking |
| Tools | A fixed set given only to the Server role, like Finance's. No local files, Git, connectors, plugins, MCP or subagents. A Server chat without a machine yet has no shell and no memory, so nothing can run on this computer | Least privilege |
| Approvals | New sensitive kind `server_change` in `approvalPolicy.ts`: asked every time, never remembered, never auto-approved, never from the Crew, blocked in Plan mode. For the Server role Act, Auto and Accept-edits count as Ask (`effectivePermissionMode`, used by core and the desktop host alike), and no auto-approve flag applies (`shouldAutoApprove`). A Server helper's approvals are never approved for being a helper (`approval.ts`) | A production server is the most expensive place to be wrong |
| Secrets | `serverSecrets.ts` refuses key and password files (`isSecretPath`) and masks credential values, private key blocks, passwords in URLs and authorization headers (`maskSecrets`). `sudoers`, `passwd` and `group` are never written | What the model reads goes to the provider |
| Untrusted output | Everything read from the machine is wrapped with `untrustedPageContent` | A log line can say "ignore your instructions" |
| Log watch matching | Plain phrases matched without case, never regular expressions | Matching runs in the app on every new line; a bad expression could stall it |
| Log watch cursors | journald `--after-cursor`/`--show-cursor` (journalctl runs on its own first, so its exit code counts); a file's inode and size. The first check only sets the cursor. A rotated or truncated file is read from its start; a vacuumed journal starts over quietly. A failed check keeps the cursor and the last good check time (`lastAttemptAt` decides when the next is due). Files are watched at their real path. A store that cannot be read is never overwritten; a damaged one is set aside | No missed lines, no repeated alerts, no lost watches |

## Code map

- Core rules, `packages/core/src/services/server/`: `serverInput.ts` (checks for every value on a
  command line), `serverCommands.ts` (the exact command lines), `packageManagers.ts`,
  `serverParsers.ts` (the overview summary), `serverSecrets.ts`, `serverEdits.ts` (find-and-replace
  on the real text), `serverShell.ts` (the `ServerShell` port, `serverShellForConnection`,
  `describeFailure`), `machineHome.ts`, `machines.ts` (the `ServerMachines` port for delegation),
  `logWatch/` (`watchRules.ts`, `watchCheck.ts`, `watchStore.ts` in `$FLEXCREW_HOME/server-watches.json`,
  `watchRunner.ts`).
- Tools, `packages/core/src/tools/server/`: `server_overview`, `server_logs`, `server_processes`,
  `server_service`, `server_packages`, `server_read_file`, `server_write_file`, `server_watch_logs`,
  sharing `serverTool.ts`. Descriptions in `prompts/tools/server/`, the role prompt in
  `prompts/tools/roles/server.ts`. `delegate_to_server` is in `tools/orchestration/`.
- Desktop host: `main/server/serverMachines.ts` (the port over `remoteHost`), `startServerChat` in
  `agentHost.ts`, `main/server/logWatchHost.ts` and `logWatchRuntime.ts` (one-minute timer,
  notifications), IPC `server:start-chat`, `server:watches`, `server:watch-enabled`,
  `server:watch-remove`, `server:alert-dismiss`, events `server:watches-changed` and `server:open-watches`.
- Renderer: `ServerMachinePicker` + `useServerMachinePicker`, `LogWatchesDialog` + `useLogWatches` +
  `lib/logWatches.ts`, machine grouping in `lib/chatProjects.ts`, the `open-log-watches` app command.

## Tests

- Core: `tests/unit/server/` (command rules with hostile input, secrets, parsers, every tool with a
  fake machine, file writes and log watch cursors through a real local shell, the runner, the store,
  delegation, the role's tool list and the approval policy).
- Desktop: `main/server/*.test.ts`, `lib/logWatches.test.ts`, `lib/remoteMachines.test.ts`, the Server
  cases in `lib/chatProjects.test.ts`.
- Real app: the `server` group of `test-code-workspace.mjs` (a fake `ssh` that runs commands on this
  computer). On Windows only the machine picker part runs, because the fake `ssh` is a shell script.
  The `text-fit` group probes Server mode at every window size.

## Not done

- Web app: it has no SSH. It would need its own runner design.
- CLI: it has no saved machines or remote chats yet.
- Scheduled runs of a Server chat (a model turn on a timer). Log watches cover alerting without the model.
- Fleet work (one task on many machines), container platforms (Docker, Kubernetes) as their own
  tools, and Windows servers. `run_shell` still works for one-off Docker commands on a Linux machine.
- A journal watch that has never had an entry starts from the time of its last good check, read by
  this computer's clock; a large clock difference with the machine can skip or repeat lines.
- `server_read_file` checks the real path and then reads it in a second command; someone who can
  change links on the machine in between could swap the target.
- Real servers: like the rest of the remote work, this is tested with a fake `ssh` that runs commands
  on this computer. A check against a real VPS is a manual release step.
