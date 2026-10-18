# Remote machines: SSH and WSL

Status: saved machines, shells, chats on a machine, their Changes pane, file editor, pull requests, dev-server preview, worktrees and saved passwords are shipped. Written 2026-11-26.

## What a user can do today

- Save machines under the command palette entry "Remote machines (SSH, WSL)…": an SSH host (name,
  address or an alias from `~/.ssh/config`, optional user, port, key file and jump host) or a WSL
  distribution.
- **Test** runs one harmless command with `BatchMode=yes`, so it never hangs on a prompt. A failure
  says why, and for an authentication failure how to continue (ssh-add, a key file, or connect from
  the terminal).
- **Open shell** types `ssh …` (or `wsl.exe -d <distro>`) into the open chat's terminal. The terminal
  is a real pty, so a password or key passphrase is asked there, where the user types it. FlexCrew
  never sees or stores one. The terminal rule is unchanged: a command starts only from the user's click.

## Decisions

| Question | Decision |
|---|---|
| Transport | The system `ssh` and `wsl.exe` with argument arrays, never a string given to a local shell. Keys, the agent, `~/.ssh/config` and jump hosts all work because ssh does the work. |
| Passwords | Not stored unless the user chooses "Save password…" for a machine: then in the OS keyring, passed to ssh through `SSH_ASKPASS` only. Interactive use still asks in the terminal. Without a saved password FlexCrew's own commands use `BatchMode` and need a key or an agent. |
| Validation | Every field of a saved machine is checked (`services/remote/connection.ts`): host and user patterns forbid a leading `-`, a key file must be a full path, a jump host must look like `[user@]host[:port]`, and the host comes after `--` in every command. |
| Child environment | `remoteExec.ts` passes only `PATH`, `HOME`, `USER`, `SSH_AUTH_SOCK` and a few others, never `process.env`. Output and run time are bounded. |
| Storage | `$FLEXCREW_HOME/remote-connections.json`, mode 0600, written atomically, entries that no longer validate are dropped on read. |
| Filesystem seam | Two interfaces over the same POSIX commands: `WorkspaceIo` (`workspace/workspaceIo.ts`, with `RemoteIo`) for the tools that read and write the chat's folder, and `RepoAccess` (`services/remote/repoAccess.ts`, `remoteRepoAccess`) for Git, worktrees, the Changes and file panes, timeline and fork. A write goes to a temporary file next to the target (mode copied from the file it replaces) and is renamed, so a dropped connection leaves the old file. Tested by running the same command lines through a local shell. Both send the same command lines for the real path, size and atomic write (`services/remote/remotePosix.ts`). |

## Chats on a machine (shipped, second slice)

"Start chat here" on a saved machine asks for a folder there (checked with one command), then opens
a Code chat that works in it:

- **Files**: `Workspace` now takes a `WorkspaceIo` (`workspace/workspaceIo.ts`). The default is the
  local disk; `RemoteIo` (`services/remote/remoteIo.ts`) runs one short POSIX command per operation
  over ssh (or `wsl.exe`) and waits for it, so every tool built on `Workspace` (read, write, edit,
  list, tree, search, glob, filename search) works unchanged. Listing and searching are single
  commands (`find`, `grep`), not one per file. Scope checks use the machine's `realpath`, so a symlink
  out of the folder is refused there too. Paths use `path.posix`.
- **Commands**: a chat with `config.remote` always uses the new `ssh` execution tier
  (`execution/remoteExecutor.ts`), after the same command policy, in the remote folder, with the same
  approvals. Git tools (`runGit`) run `git` there. `app_control` still refuses (not the host tier).
- **Where the chat's own data lives**: on this computer, in `$FLEXCREW_HOME/remote/<machine>/<folder>`
  (`projectRoot` of the config); the remote folder is `config.remote.folder`. The machine is copied
  into `remote-chats.json` when the chat starts, so removing or editing the saved entry never turns the
  chat into a local one.
- **Needs a key or the SSH agent**: FlexCrew's commands run with `BatchMode`, so a password cannot be
  asked. (Use `ssh-add`, a key file, or open a shell from the dialog.)
- **Latency**: each operation is a round trip; with the ssh control socket (`ControlMaster`, in
  `$FLEXCREW_HOME/ssh`) it is around a tenth of a second. The calls are synchronous like the local
  ones were, so a very slow link makes the app pause while a tool waits.

## What is not done

(Done since the second slice: the Worktree toggle works for a chat on a machine that has not started: the worktree, its branch and `.worktreeinclude` copies are made on the machine (`createSessionWorktree({ access })`), the chat's folder in `remote-chats.json` becomes the worktree, branch and start commit are kept in the worktree link so state reads never ask the machine, removal needs the exact loss confirmed and puts the chat back on the repository folder, and a machine's worktrees are never swept automatically; a password can be saved for an SSH machine ("Save password…" in the Remote machines dialog): it goes into the OS keyring through the existing `CredentialStore` (`main/remote/remotePasswords.ts`; the file on disk holds only credential ids), is never sent back to the renderer, is forgotten when the machine is removed or its address (host, user, port, jump host, kind) changes, and reaches ssh only through `SSH_ASKPASS` (`services/remote/askpass.ts`): a private helper script that answers password and passphrase prompts and fails every other question (an unknown host key still fails), the value passed in the environment of that one ssh process, `BatchMode=no` with one password attempt. It is looked up when ssh runs, so a chat that is already open uses a password saved later. Needs OpenSSH 8.4 or newer (`SSH_ASKPASS_REQUIRE`); `preview_start` works for a chat on a machine: `launch.json` is read there (`readLaunchConfig(root, access)`), the approval says "Runs on: <machine>", the server runs there over ssh with a terminal (so ending the connection ends it) and a second `ssh -N -L` process forwards its port to the same port on localhost, so the page opens like a local one (`createRemotePreviewTarget`; WSL forwards localhost itself; readiness is a connection through the tunnel that stays open, free-port check looks at both ends); pull requests for a chat on a machine run `git` and the host CLI there (`createRemoteCliRunner`, `services/git/adapters/remoteCli.ts`: argument arrays quoted as single words, stdin for the description, exit 127 means not installed), so the push and the sign-in are the machine's own; the file pane opens, edits and saves files on the machine (`openWorkspaceFile` / `saveWorkspaceFile` take a `RepoAccess`, so the revision check, conflict rule and view-only rules are the same);  the Changes pane and rejecting a file read the machine's own Git and disk (`RepoAccess`, `services/remote/repoAccess.ts`, one short command per call, the same rules and tests as the local form); `file_info`, `create_directory`, `delete_path`, `move_path` and `detect_project_type` work on the machine through `WorkspaceIo`; the chat header shows a badge with the machine's name.)

- Also done since: the Tests pane (commands read on the machine, runs over ssh or WSL), issues, timeline and "Fork from here" (the fork is a chat on the same machine, in a new worktree there), and the model race (every candidate is a chat on the machine and folder).
- Still local-only: `app_control`, the terminal pane opening the machine's shell as its own tab (Open shell in this dialog types the ssh line into the chat's terminal), a worktree for a chat that already has messages, `compare_to_design`, and edit snapshots for edits made by commands on the machine (the timeline lists file-tool edits only).
- A machine's worktree link is trusted for state reads: if the worktree is deleted on the machine behind FlexCrew's back the toggle keeps showing it until the chat's next command fails.
- Large files: reads over 5 MB are refused.

Screenshot capture and desktop control stay on this computer.

To look after the machine itself (services, packages, logs, config files) rather than a project folder on it, ask a Code or Cowork chat to use the server tools ([Remote machines in Code and Cowork](server-agent.md)).

## Limits

Nothing here was run against a real SSH server or a real WSL distribution. The tests put a fake `ssh`
first on PATH that runs the remote command with a local shell, so the real argument lists, quoting,
spawning, file operations and a whole agent turn (read, write, search, shell, git) are exercised, and a
real-app check starts a chat that way. What a real server adds (authentication, latency, a dropped
connection mid-write, a remote without `readlink -f`) was not tested. Windows was not run.
