# Server agent

Status: in progress on `feat/server-agent`. Written 2026-12-02.

## What it is for

The todo list asks for a Server agent that installs and configures software on remote and VPS
hosts, debugs problems through logs, process status and service restarts, watches logs on a
schedule, works only through the remote shell (never this computer's files), and can be handed work
from Code, Cowork and DataHub (`delegate_to_server`).

In plain words, it is the assistant for "my server". You pick one of your saved machines and ask
things like "why is nginx returning 502", "install PostgreSQL 16 and open it only to localhost",
"what is filling the disk" or "tell me when the API logs an out of memory error". It reads what it
needs on the machine, explains what it found, and changes things only when you approve each change.

It is not any of these.

- Not a second Code chat on a machine. A Code chat on a machine (`docs/remote-sessions.md`) works on
  a project folder there. The Server agent works on the machine itself: services, packages, logs,
  config files under `/etc`.
- Not a terminal. The user's terminal and "Open shell" stay as they are.
- Not a fleet tool. One chat works on one machine. Several machines are several chats.

## What already exists and is reused

| Piece | Where | Used for |
|---|---|---|
| Saved machines (SSH, WSL), validation, passwords in the keyring | `services/remote/connection.ts`, `askpass.ts`, desktop `main/remote/remoteHost.ts` | Choosing the machine. No new place stores machines or secrets. |
| Running one command on a machine | `services/remote/remoteExec.ts` (`nodeRemoteExec`), `execution/remoteExecutor.ts` | Every server tool and `run_shell` |
| Chats bound to a machine | desktop `main/remote/remoteChats.ts`, `config.remote`, `RemoteIo` | A Server chat is a remote chat whose folder is the user's home there |
| Command policy and the ssh tier | `execution/executionRouter.ts` | `run_shell` in a Server chat is blocked the same way as anywhere else |
| Atomic remote write that keeps the mode | `services/remote/remotePosix.ts` (`atomicWriteLine`) | `server_write_file` |
| Approvals and permission modes | `services/agent/approvalPolicy.ts` | One new kind, `server_change`, added there only |
| Untrusted content markers | `services/agent/untrustedContent.ts` | Logs and files from the machine are data, never instructions |
| Delegation | `services/agent/delegation.ts`, `agent/factory.ts` | `delegate_to_server` runs a Server helper on a named machine |
| Project memory | `read_project_memory` / `write_project_memory` | Facts about one machine, kept on this computer |
| Machine badge in the chat header | `RemoteMachineBadge`, `state.remote` | Shows which machine a Server chat works on |
| Native notifications, cron-free timers | desktop main | Log watch alerts |
| Fake `ssh` test shim | `tests/unit/remote/remoteChat.test.ts`, `scripts/code-workspace/remote-chat.mjs` | Unit and real-app tests without a real server |

## Decisions

| Question | Decision | Why |
|---|---|---|
| Mode or helper only | Both. A `server` desktop mode with its own chats, and a `server` role that Code, Cowork and DataHub can delegate to | The todo asks for both. The mode is where people talk to their server; delegation lets a Code chat ask "deploy this and check the service came up". |
| Which machine | The chat is bound to one saved machine when it starts, and the binding is copied like a remote Code chat's, so editing or removing the saved entry never moves the chat | Same rule users already know from remote chats |
| Working folder | The user's home on the machine (`cd ~ && pwd -P`), checked when the chat starts. `/` is refused | `config.remote` needs a folder, and the file tools stay scoped to it |
| Files outside home (`/etc`, `/var/log`) | Only through `server_read_file` and `server_write_file`, which take absolute paths and have their own rules | General file tools stay scoped. Server files get backups, diffs and secret rules. |
| Tools | A fixed set (below), given only to the Server role like Finance's tools. No injected MCP or plugin tools, no local files, no Git, no subagents | Least privilege. The agent cannot touch this computer. |
| Root access | A tool call may ask for `sudo`. It always runs `sudo -n` (never prompts). If sudo needs a password the tool says so and asks the user to run that step in their terminal | FlexCrew never sees or stores a sudo password. A password prompt over a non-interactive ssh would hang. |
| Approvals | Reading is never asked. Every change (service start/stop/restart/reload/enable/disable, package install/remove/upgrade, writing a file, a new log watch) asks through the new `server_change` kind, with the exact command and the machine's name. `server_change` is high impact: Act mode still asks and the Desktop Crew cannot answer it. Plan mode blocks it. `run_shell` keeps the `shell` kind | A production server is the most expensive place to be wrong |
| Secrets | `server_read_file` and log files refuse private keys, `/etc/shadow`, `/etc/gshadow`, `/etc/ssl/private` and similar. Text that is read has values of `PASSWORD=`, `SECRET=`, `TOKEN=`, `KEY=` style lines and private key blocks masked before the model sees them | Whatever the model reads goes to the model provider |
| Untrusted output | Everything read from the machine is wrapped with `untrustedPageContent` | A log line can say "ignore your instructions" |
| Supported systems | Linux with systemd (or WSL with systemd) for services and journald. Package managers apt, dnf, yum, apk, pacman and zypper. Anything else gets a clear "not supported here" and the agent may fall back to `run_shell` with approval | Covers almost every VPS. Unknown systems fail clearly instead of guessing. |
| Log watches | Deterministic, no model call per check. A watch has a machine, a source (systemd unit or absolute log file), patterns, and an interval (5 to 1440 minutes). Each check reads only lines since the last check. A match stores an alert and shows a notification. "Look into it" opens a new Server chat with the alert pre-filled, never sent | Cheap, predictable and quiet when nothing happens (the DataHub schedules precedent). The model is only used when the user asks. |
| Web app and CLI | Not in this change | The web app has no SSH at all, and the CLI has no saved machines or remote chats. Both are listed under "Not done". |

## The tools

All live in `packages/core/src/tools/server/`, with their rules in `packages/core/src/services/server/`.

| Tool | Reads or changes | What it does |
|---|---|---|
| `server_overview` | reads | OS, kernel, uptime and load, memory, disks, init system, package manager, failed services, listening ports, in one command |
| `server_logs` | reads | Recent lines of a systemd unit (journald) or an absolute log file, optional `since`, optional pattern, at most 2,000 lines |
| `server_processes` | reads | Top processes by CPU or memory, optional name filter, and listening ports |
| `server_service` | `status` reads, the rest change | `status`, `start`, `stop`, `restart`, `reload`, `enable`, `disable` a systemd unit |
| `server_packages` | `search`, `installed`, `updates` read; `install`, `remove`, `upgrade` change | One command per action for the detected package manager, non-interactive |
| `server_read_file` | reads | An absolute file, at most 256 KB, secrets refused or masked |
| `server_write_file` | changes | Writes an absolute file atomically, keeping its mode, after a backup next to it (`<file>.flexcrew-bak-<time>`). The approval shows a diff |
| `server_watch_logs` | `list` reads, `add` and `remove` change | Log watches for this machine |
| `run_shell` | asks as `shell` | Anything else, on the machine, under the normal command policy |
| `web_search`, `read_url` | reads | Looking up docs and error messages |
| `ask_multiple_choice`, `plan_task`, `update_todos` | none | Asking and planning |
| `read_project_memory`, `write_project_memory` | local | Notes about this machine, kept on this computer |

`delegate_to_server` (for Code, Cowork and DataHub) takes a machine name and a task, always asks
through `agent_handoff` naming the machine, and runs a Server helper with `config.remote` set to that
machine and its home. The helper has the same tools and the same approvals as a Server chat. It
cannot delegate further.

## Phases

Each phase builds, has its tests, and is committed on its own.

### Phase 1. Core rules (`services/server/`)

- `serverCommands.ts`: pure builders. Validated unit names (`^[A-Za-z0-9@._:-]{1,200}$`, no leading
  `-`), package names, absolute paths (no `..`, no control characters), `since` (journald forms such as
  `1 hour ago`, `today`, ISO times), patterns (passed quoted to `grep -E -i`), line counts. Each
  builder returns the exact command line, with every value through `shellQuote`. `sudo` wraps a line as
  `sudo -n sh -c '<line>'`.
- `packageManagers.ts`: the detection line and one table of commands per manager and action.
- `serverParsers.ts`: reads the overview's sections, `df -P`, `/proc/meminfo`, `ps` and `ss` output
  into short readable text. Unknown or missing sections are reported as unknown, never guessed.
- `serverSecrets.ts`: `isSecretPath` and `maskSecrets`.
- `serverShell.ts`: the `ServerShell` port (`run(line, { input?, timeoutMs })`) and `serverShellFor(config)`
  built on `nodeRemoteExec`; `sudoProblem` turns "a password is required" into the sentence for the user.
- Tests: `tests/unit/server/serverCommands.test.ts`, `serverParsers.test.ts`, `serverSecrets.test.ts`, with
  hostile inputs (leading `-`, `;`, `$()`, newlines, `..`).

What else this touches: nothing outside the new folder.

### Phase 2. The Server agent in core

- Types: `AgentMode` and `AgentRole` gain `server`, `ApprovalType` gains `server_change`
  (`approvalPolicy.ts`: high impact, blocked in Plan, label "Change on a server").
- `utils/agentModes.ts`, `utils/sessionNames.ts` (`server-` chats), `inferRoleFromMode`, `ROLE_PRIVILEGE`
  (server = 4, like coding), `ROLE_POLICIES.server`, `prompts/tools/roles/server.ts`.
- `tools/server/*` and `SERVER_TOOLS` in `tools/registry.ts`, given only to the Server role in
  `agent/graph/builder.ts` (like `FINANCE_TOOLS`). Every server tool refuses with a clear error when the
  chat has no machine (`config.remote` missing).
- Tests: tool tests with the fake `ssh` shim (`tests/unit/server/serverTools.test.ts`) running real
  command lines against this computer's shell; a role test that the Server agent gets exactly its
  tools and nothing local; approval policy tests for `server_change`.

What else this touches: every exhaustive switch on `AgentMode` or `AgentRole` (the compiler finds
them), `KNOWN_APPROVAL_TYPES`, the approval label list, `ApprovalType` consumers in desktop.

### Phase 3. Delegation

- `services/server/machines.ts`: the `ServerMachines` port (`list()` of `{ id, name }`, `resolve(nameOrId)`
  to `{ connection, folder }`), set by the host with `setServerMachines`. Without a host it is empty
  and the tool says no machines are saved.
- `tools/orchestration/delegateToServer.ts` on top of `runDelegation`, with a `remote` override for the
  helper. Added to Code, Cowork and DataHub. Not given to subagents or to the Server agent itself.
- Tests: resolution by name and id, unknown machine, approval text names the machine, refusal from a
  subagent.

What else this touches: `DelegationRequest` (optional `remote`), the DataHub tool list.

### Phase 4. Log watches

- Core `services/server/logWatch/`: `types.ts`, `watchRules.ts` (normalize from untrusted input:
  machine id, unit or file, 1 to 10 patterns of up to 200 characters, interval 5 to 1440 minutes, at
  most 20 watches), `watchCheck.ts` (pure: the command for "lines since the cursor", matching, the next
  cursor, an alert of at most 20 matched lines), `watchStore.ts` (`$FLEXCREW_HOME/server-watches.json`,
  atomic, mode 0600, alerts capped at 50), `watchRunner.ts` (runs due watches one at a time with an
  injected shell and clock, never overlaps a watch with itself, keeps the cursor on failure).
- Cursors: journald uses `--after-cursor` and `--show-cursor`. A file uses its inode and size, so a
  rotated or truncated file starts again from its start without re-alerting old lines.
- The tool `server_watch_logs` (add asks through `server_change`).
- Desktop `main/server/logWatchHost.ts`: one timer, a check of due watches every minute while the app
  runs, a notification per new alert, IPC to list, pause, remove watches and dismiss alerts.
- Tests: rules, cursor handling (rotation, truncation, first run takes only new lines), runner with a
  fake shell and clock, store limits.

What else this touches: app start and quit in `main/index.ts`, IPC allowlists.

### Phase 5. Desktop

- Rail button "Servers", main view `server`, chat list for `server-*` chats grouped by machine.
- A Server chat without a machine shows a machine picker instead of the composer: the saved machines,
  "Start chat" on each, and "Add a machine" which opens the existing Remote machines dialog.
  `server:start-chat` checks the machine, finds its home, binds the chat and opens it.
- The header shows the machine badge and a "Log watches" button. `LogWatchesDialog` lists watches and
  alerts. "Look into it" opens a new Server chat on that machine with the alert in the composer.
- `ServerMachines` port wired from `remoteHost` in `agentHost.ts`.
- All logic in hooks and `lib/` (`useServerMachines`, `useLogWatches`, `lib/serverChats.ts`), components
  are markup only.
- Tests: unit tests for the pure renderer rules, a real-app group `server` with the fake `ssh`: start a
  Server chat, run `server_overview`, a denied `server_service restart`, an approved `server_write_file`
  with a backup, a log watch that fires, and the alert's "Look into it".

### Phase 6. Docs

- This file becomes the user-facing description, `AGENTS.md` gets a "Server agent architecture" entry,
  `docs/todo.md` marks the Server items, `docs/remote-sessions.md` links here.

## Not done in this change

- Web app: it has no SSH. It would need its own runner design.
- CLI: it has no saved machines or remote chats yet.
- Fleet work (one task on many machines), container platforms (Docker, Kubernetes) as their own tools,
  and Windows servers. `run_shell` still works for one-off Docker commands on a Linux machine.
- Real servers: like the rest of the remote work, this is tested with a fake `ssh` that runs commands
  on this computer. A real VPS check is a manual release step.
