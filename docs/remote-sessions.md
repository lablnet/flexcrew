# Remote machines: SSH and WSL

FlexCrew can save the machines you work on (SSH hosts and WSL distributions), open a shell on them,
and run a whole Code chat in a project folder there: files, commands, Git, previews, tests and pull
requests all happen on the machine.

To look after the machine itself (services, packages, logs, config files) rather than a project
folder on it, ask a Code or Cowork chat to use the server tools
([Remote machines in Code and Cowork](server-agent.md)).

## Saved machines

Machines are managed in two places: "Remote machines (SSH, WSL)…" in the command palette, and
**Settings → Remote machines**, which also lists the log watches. You can save up to 50.

- **Add machine** saves an SSH host (name, address or an alias from `~/.ssh/config`, optional user,
  port, key file and jump host) or a WSL distribution.
- **Test** runs one harmless command. It never hangs on a prompt: it uses `BatchMode=yes`, or the
  saved password when there is one. A failure says why, and for an authentication failure how to
  continue (`ssh-add`, a key file, or connect from the terminal).
- **Open shell** types `ssh …` (or `wsl.exe -d <distro>`) into the open chat's terminal. A password or
  key passphrase is asked there, where you type it; FlexCrew does not store it. The command starts
  only from your click.
- **Save password…** (SSH only) keeps a password for the machine in the system keyring. **Forget
  password** removes it. See [Passwords](#passwords).
- **The switch** on a machine hides it from agents: the server tools no longer list or use it. Its
  settings and saved password stay, and so do its log watches.
- **Start chat here** (in the palette dialog) opens a Code chat in a folder on the machine.

## Chats on a machine

"Start chat here" asks for the full path of a folder, checks it with one command, then opens a Code
chat that works in it. The chat header shows a badge with the machine's name.

- **Files**: the tools that read, write, edit, list, search and move files work on the machine, one
  short POSIX command per operation. Listing and searching are single commands (`find`, `grep`), not
  one per file. Scope checks use the machine's real paths, so a symlink out of the folder is refused
  there too.
- **Commands**: they always run on the machine in the chat's folder (the `ssh` execution tier), after
  the same command policy and with the same approvals as on this computer. Git tools run `git` there.
- **File and Changes panes**: they open, edit, save and reject files on the machine, with the same
  conflict and view-only rules as local files.
- **Worktree**: the Worktree toggle works for a chat that has not started. The worktree, its branch and
  the `.worktreeinclude` copies are made on the machine, and the chat's folder becomes the worktree.
  Removing it needs the exact loss confirmed and puts the chat back on the repository folder. A
  machine's worktrees are never removed automatically.
- **Preview**: `preview_start` reads `launch.json` on the machine, and the approval says "Runs on:
  <machine>". Over SSH the server runs there with a terminal, so ending the connection ends it, and a
  second `ssh -N -L` process forwards its port to the same port on localhost, so the page opens like a
  local one. The port must be free at both ends. WSL forwards localhost itself.
- **Pull requests and issues**: `git` and the host's command line tool run on the machine, so the push
  and the sign-in are the machine's own. A tool that is missing there is reported as not installed.
- **Tests**: the Tests pane reads the project's test commands on the machine and runs them there.
- **Timeline and model race**: "Fork from here" makes a chat on the same machine in a new worktree
  there, "Restore files to here" restores files there, and every candidate of a race is a chat on the
  same machine and folder.

The chat's own data stays on this computer, in `$FLEXCREW_HOME/remote/<machine id>/<folder>`. The
machine is copied into `$FLEXCREW_HOME/remote-chats.json` when the chat starts, so editing or removing
the saved entry never turns the chat into a local one.

## Passwords

FlexCrew's own commands cannot answer a prompt, so a machine needs a key, the SSH agent or a saved
password. Passwords are stored only when you choose to save one:

- The password goes into the OS keyring. The file on disk (`remote-passwords.json`) holds only
  credential ids, and the password is never sent back to the window.
- It is forgotten when the machine is removed or its address (kind, host, user, port, jump host)
  changes.
- It reaches ssh only through `SSH_ASKPASS`: a private helper script answers password and passphrase
  prompts and fails every other question, so an unknown host key still fails. The value is passed in
  the environment of that one ssh process, with one password attempt.
- It is looked up each time ssh runs, so a chat that is already open uses a password saved later.
- It needs OpenSSH 8.4 or newer (`SSH_ASKPASS_REQUIRE`).
- It is not used for a machine with a jump host. Use a key or the agent there.

## How it works

| Part | How |
|---|---|
| Transport | The system `ssh` and `wsl.exe` with argument arrays, never a string given to a local shell. Keys, the agent, `~/.ssh/config` and jump hosts all work because ssh does the work. |
| Validation | Every field of a saved machine is checked (`services/remote/connection.ts`): host and user patterns forbid a leading `-`, a key file must be a full path, a jump host must look like `[user@]host[:port]`, and the host comes after `--` in every command. |
| Child environment | `remoteExec.ts` passes only `PATH`, `HOME`, `USER`, `SSH_AUTH_SOCK` and a few others, never the whole environment. Output and run time are bounded. |
| Storage | `$FLEXCREW_HOME/remote-connections.json`, mode 0600, written atomically. Entries that no longer validate are dropped on read. |
| Tools' files | `WorkspaceIo` (`workspace/workspaceIo.ts`): the local disk, or `RemoteIo` (`services/remote/remoteIo.ts`) for a machine, so every tool built on `Workspace` works in both. |
| Git, worktrees, panes, timeline and fork | `RepoAccess` (`services/remote/repoAccess.ts`, `remoteRepoAccess`). |
| Shared commands | Both send the same command lines for the real path, size and atomic write (`services/remote/remotePosix.ts`). A write goes to a temporary file next to the target (mode copied from the file it replaces) and is renamed, so a dropped connection leaves the old file. |
| Shell commands | `execution/remoteExecutor.ts`. |
| Pull request tools | `createRemoteCliRunner` (`services/git/adapters/remoteCli.ts`): each argument is quoted as a single word, and the description goes in on stdin. |
| Preview | `createRemotePreviewTarget` (`services/preview/adapters/remotePreviewHost.ts`). |
| Speed | Each operation is a round trip. An ssh control socket (in `$FLEXCREW_HOME/ssh`, not on Windows) keeps the connection open between them, which brings one to around a tenth of a second. |

Paths under `services/`, `workspace/` and `execution/` are in `packages/core/src/`. The desktop side is
in `apps/desktop/src/main/remote/`.

## Limits

- The tools wait for each file operation, so a very slow link makes the app pause meanwhile.
- Files over 5 MB are not read.
- These work only with a project on this computer: `app_control`, `compare_to_design`,
  `place_reference_image`, the local code index, background commands (`start_background_task` and
  `run_in_background`), and a worktree for a specialist.
  Background command requests in a remote chat are refused; they never launch on the local computer. Run the command normally on the remote machine instead.
- A project's own custom specialists are not read from the machine. Your own (`~/.flexcrew/agents/`)
  work.
- A chat on a machine cannot start a nested chat or a new chat by voice, and it cannot be forked from a
  reply. Fork it from the timeline.
- A worktree cannot be added to a chat that already has messages.
- The timeline lists edits made with the file tools only, not those made by commands on the machine.
- The machine's shell is not a terminal tab of its own. **Open shell** types the ssh line into the
  chat's terminal.
- If a worktree is deleted on the machine outside FlexCrew, the toggle keeps showing it until the
  chat's next command fails.
- Private mode refuses remote machines.
- Screenshot capture and desktop control stay on this computer.
- Chats on a machine have not been run against a real SSH server or a real WSL distribution. The tests
  put a fake `ssh` first on `PATH` that runs the remote command with a local shell, so the real
  argument lists, quoting, spawning, file operations and a whole agent turn (read, write, search,
  shell, Git) are exercised, and a real-app check starts a chat that way. What a real server adds
  (authentication, latency, a dropped connection in the middle of a write, a machine without
  `readlink -f`) is not tested. Neither is Windows.
