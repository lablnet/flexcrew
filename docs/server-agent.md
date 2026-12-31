# Remote machines in Code and Cowork (server tools)

## What it is for

Code and Cowork chats can look after the user's remote machines: a VPS or server over SSH, or a
WSL distribution. Ask "why is nginx on my web server returning 502", "deploy this to Flexcrew's server
and check the service came up", "install PostgreSQL 16 there" or "tell me when the API logs an out
of memory error". The agent reads what it needs on the machine, explains what it found, and changes
things only after you approve each change.

A Code chat that works in a project folder on a machine ([Remote machines: SSH and
WSL](remote-sessions.md)) is a different thing. The server tools work on the machine itself (services,
packages, logs, config files under `/etc`) from any Code or Cowork chat, and each call names the
machine.

## Using it

- **Save a machine.** Tell the agent the address, the user and the key file, for example "connect to
  203.0.113.7 as ubuntu with the key ~/.ssh/Flexcrew.pem". It proposes saving the machine. You approve
  it on a card in the chat, and FlexCrew tests the connection once. Machines can also be added, edited
  and tested under **Remote machines** in the command palette or in Settings. A machine that is
  switched off there is hidden from the agent.
- **Passwords and keys are taken out of messages.** When a message holds a password for a machine
  or a pasted private key, FlexCrew replaces it with `******` before the message goes anywhere, sends
  the rest, and says so in the conversation. The model and the saved chat never see it. If the
  message asks to save that machine, the password goes straight into your system keyring for it
  (the agent only says "use the password from the message"). It is kept in memory for ten minutes at
  most and then forgotten. A pasted private key is only removed: give the path of the key file instead.
- **Then just ask.** The agent uses the server tools with the machine's name.
- **Approvals.** Reading never asks. Every change asks, every time, with the machine's name and the
  exact command, in every permission mode, Act included: restarting or stopping a service,
  installing or removing a package, changing a file (you see the difference first), any command run
  there with `server_run`, saving a machine, adding or removing a log watch. These approvals are
  never remembered, the Desktop Crew cannot answer them, and Plan mode blocks them.
- **Files** it changes keep their owner and mode, and the previous version is kept in
  `~/.flexcrew-backups/` on the machine (named after the file's path and the time). Not beside the
  file, because services such as nginx load every file in their config folders. Private keys and
  password files are never read. Values that look like passwords or tokens are shown to the agent as
  `[hidden]`, and edits are applied to the real file, so those values stay as they are. In the chat
  the change shows as a card with the file's path and "on <machine>". It has no Open button, because
  the file is not on this computer.
- **Root.** The agent tries without sudo first and asks for sudo only when a command lacks rights.
  It always uses `sudo -n`, which never asks for a password. If your sudo needs one, the agent tells
  you to run that step in your own terminal.
- **Log watches.** Ask "tell me when nginx on my web server logs an error" and the agent proposes a
  watch (a service's journal or a log file, a few phrases, an interval from 5 minutes to a day).
  After you approve, the app checks only the new lines at that interval (15 minutes unless you say
  otherwise) while it is open, without using the model, and shows a notification when a line contains
  one of the phrases. "Log watches and alerts…" in the command palette, a click on the notification, or
  **Settings → Remote machines** lists them. Pause, resume or remove a
  watch there. **Look into it** opens a new chat with the alert in the message box, naming the machine.
  Nothing is sent until you send it.
- **Checks on a schedule.** A schedule (Scheduled in the rail) can run a Code or Cowork prompt such
  as "check the nginx and API logs on my web server for errors since yesterday and tell me what you
  find" every night at 2 AM. Reading needs no approval, so it runs unattended; any change it wants to
  make waits for you.

## Testing it on your own computer

You need a machine that runs `sshd`. On a Mac, Remote Login (System Settings → General → Sharing)
is enough to try the tools against the Mac itself (no systemd there, so the service and journal
tools say so). For the whole set, a Linux machine with systemd is best:

1. **Windows:** a WSL distribution with systemd and `sshd` on port 2222. The server tools were tested
   with this setup:
   ```
   wsl --import FlexCrewTest H:\wsl\flexcrew-test ubuntu-noble-wsl-amd64-wsl.rootfs.tar.gz
   ```
   then in it: `/etc/wsl.conf` with `[boot] systemd=true`, `apt-get install openssh-server nginx sudo`,
   `Port 2222` and `PasswordAuthentication no` in `/etc/ssh/sshd_config.d/`, a user `deploy` with your
   public key in `~/.ssh/authorized_keys`, and `deploy ALL=(ALL) NOPASSWD: ALL` in `/etc/sudoers.d/`.
2. **macOS or Linux:** any Ubuntu VM (UTM, Multipass, a cloud VM) with the same setup, or a container
   with systemd.

Then, in a Code chat:

1. "Save my test server: host localhost, port 2222, user deploy, key /path/to/flexcrew_test." Approve
   the card. The reply says FlexCrew reached it.
2. "Give me an overview of my test server." No approval; you get the system, memory, disks, failed
   services and ports.
3. "Show the last nginx error log lines." No approval.
4. "Change the nginx welcome page title to FlexCrew and reload nginx." Approve the file change (the
   card shows the difference), the config test and the reload. The old file is in `~/.flexcrew-backups/`.
5. "Restart nginx", then deny it. Nothing changes.
6. "Tell me when /var/log/nginx/error.log has 'emerg' in it." Approve the watch. Write a matching line
   on the machine; the notification appears at the next check (5 minutes at the soonest). To check
   sooner, pause and resume the watch.
7. Send "ssh to my test server as root, the password is Hunter2! and check the disk". The message
   goes out as "… the password is ****** and check the disk", and a note in the conversation says a
   password was taken out.

## How it works

| Part | How | Why |
|---|---|---|
| Where it lives | Tools in the global list (`tools/server/`), so Code and Cowork agents have them; roles with their own allow list (Chat, Design, Diagram, Finance, DataHub, read-only specialists) do not. There is no separate mode, role or chat for servers | One place to work in; a deploy and the code it ships are the same conversation |
| Which machine | Every tool takes `machine`, a saved name. Core finds it through the `ServerMachines` port (`services/server/machines.ts`, desktop `main/server/serverMachines.ts` over `remoteHost`); an unknown name is refused with the saved names, and a machine that is switched off is left out | Same machines as Remote machines; core never reads the file itself |
| Saving a machine | `remote_machines` (`list`, `add`): fields checked by `normalizeConnection`, no password field, the user approves on a card, then one connection test | The user gives the address and key path in their own words |
| Passwords | `redactPasswordShare` (`services/server/passwordShare.ts`) takes machine passwords and private key blocks out of a message in the host (`turns.ts`: send, add to this turn, Side Chat) and sends the rest with `******`. A password is kept only in memory (`main/server/removedSecrets.ts`, per chat, ten minutes, handed out once) for `remote_machines` with `password_from_message`, which puts it in the keyring | A password in the chat would go to the model provider, but the user should not have to send the message again |
| Working folder | The user's home on the machine (`homeFolderOf`, read once per machine address) | Commands run there; backups go under it |
| Files outside home | Only through `server_read_file` and `server_write_file` (absolute paths, real paths checked, secret rules, backups) | Config files get backups, diffs and masking |
| Approvals | Sensitive kind `server_change` in `approvalPolicy.ts`: asked every time, never remembered, never auto-approved, never from the Crew, blocked in Plan mode | A production server is the most expensive place to be wrong |
| Any other command | `server_run`: the same command policy as a local shell, then the `server_change` approval with the exact command, output masked and fenced | The dedicated tools cannot cover every deploy |
| Secrets | `serverSecrets.ts` refuses key and password files (`isSecretPath`, also through links) and masks credential values in env, INI, YAML, JSON, PHP and XML, private key blocks, passwords in URLs and authorization headers (`maskSecrets`). `sudoers`, `passwd` and `group` are never written | What the model reads goes to the provider |
| Untrusted output | Everything read from a machine is wrapped with `untrustedPageContent` | A log line can say "ignore your instructions" |
| Log watch matching | Plain phrases matched without case, never regular expressions | Matching runs in the app on every new line |
| Log watch cursors | journald `--after-cursor`/`--show-cursor` (journalctl runs on its own first, so its exit code counts); a file's inode and size, at its real path. The first check only sets the cursor. A rotated or truncated file is read from its start; a vacuumed journal starts over quietly. A failed check keeps the cursor and the last good check time. A store that cannot be read is never overwritten; a damaged one is set aside | No missed lines, no repeated alerts, no lost watches |

## Code map

- Rules, `packages/core/src/services/server/`: `serverInput.ts`, `serverCommands.ts`,
  `packageManagers.ts`, `serverParsers.ts`, `serverSecrets.ts`, `serverEdits.ts`, `serverShell.ts`
  (`ServerShell`, `savedMachineShell`, `serverShellForConnection`, `describeFailure`), `machineHome.ts`,
  `machines.ts`, `passwordShare.ts`, `logWatch/` (`watchRules.ts`, `watchCheck.ts`, `watchStore.ts` in
  `$FLEXCREW_HOME/server-watches.json`, `watchRunner.ts`).
- Tools, `packages/core/src/tools/server/`: `remote_machines`, `server_overview`, `server_logs`,
  `server_processes`, `server_service`, `server_packages`, `server_read_file`, `server_write_file`,
  `server_run`, `server_watch_logs`, sharing `serverTool.ts`. Descriptions in `prompts/tools/server/`;
  `SERVER_TOOLS_GUIDE` (`serverGuide.ts`) is added to the Code and Cowork role prompts.
- Desktop host: `main/server/serverMachines.ts`, `main/server/logWatchHost.ts` and `logWatchRuntime.ts`
  (one-minute timer, notifications), `removedSecrets.ts` and the password removal in
  `main/agentHost/turns.ts`, IPC `server:watches`,
  `server:watch-enabled`, `server:watch-remove`, `server:alert-dismiss`, events
  `server:watches-changed` and `server:open-watches`.
- Renderer: `LogWatchesDialog` and `RemoteMachinesSettings` over `useLogWatches` and
  `lib/logWatches.ts`, the `open-log-watches` app command and palette entry.

## Tests

- Core: `tests/unit/server/` (command rules with hostile input, secrets, parsers, every tool with a
  fake machine, file writes and log watch cursors through a real local shell, the runner, the store,
  saving machines, `server_run`, the password detector, who has the tools, the approval policy).
- Desktop: `main/server/*.test.ts`, `lib/logWatches.test.ts`, `lib/latestRequest.test.ts`.
- Real app: the `server` group of `test-code-workspace.mjs`. With `FLEXCREW_TEST_SSH` set to a
  machine (`user@host:port` and `FLEXCREW_TEST_SSH_KEY` a key file) it runs against that real `sshd`;
  without it, it checks what needs no machine.

## Limits

- Only the desktop app has the server tools' machines: the web app has no SSH, and the CLI has no saved
  machines.
- One machine per tool call. There is no single task that runs on many machines at once, no tools of
  their own for container platforms, and no support for Windows servers.
- Services and journals need systemd. Packages work with apt, dnf, yum, apk, pacman and zypper.
- Files up to 256 KB can be read or changed. `server_run` stops a command after 2 minutes unless the
  agent asks for longer, 15 minutes at most.
- At most 20 log watches, with up to 10 phrases each. The last 50 alerts are kept.
- Switching a machine off hides it from the agent but does not pause its log watches.
- A password taken out of a message is used only to save a machine; `sudo` that needs a password still
  asks the user to run that step in their terminal.
- The detection is a set of patterns: an unusual way of writing a password can slip through, and a
  word after "password" in a sentence about a machine can be taken out by mistake. A message that
  starts with `/` (a slash command) is not checked.
- `server_read_file` checks the real path and then reads it in a second command; someone who can
  change links on the machine in between could swap the target.
- A journal watch that has never had an entry starts from the time of its last good check, read by
  this computer's clock.
