# Remote machines: SSH and WSL

Status: first slice shipped; chats that run on a machine are not done. Written 2026-11-26.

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
| Passwords | Not stored anywhere. Interactive use asks in the terminal. FlexCrew's own commands use `BatchMode` and need a key or an agent. An OS-encrypted store with `SSH_ASKPASS` stays a later step. |
| Validation | Every field of a saved machine is checked (`services/remote/connection.ts`): host and user patterns forbid a leading `-`, a key file must be a full path, a jump host must look like `[user@]host[:port]`, and the host comes after `--` in every command. |
| Child environment | `remoteExec.ts` passes only `PATH`, `HOME`, `USER`, `SSH_AUTH_SOCK` and a few others, never `process.env`. Output and run time are bounded. |
| Storage | `$FLEXCREW_HOME/remote-connections.json`, mode 0600, written atomically, entries that no longer validate are dropped on read. |
| Filesystem seam | `WorkspaceFs` (`stat`, `readFile`, `writeFile`, `list`) with a local adapter and a remote adapter that needs only POSIX tools on the machine (`cat`, `stat`, `ls`, `mktemp`, `mv`). A write goes to a temporary file next to the target and is renamed, so a dropped connection leaves the old file. Tested by running the same command lines through a local shell. |

## What is not done

The plan asks for chats that run on the machine with nothing read-only. That needs every tool that
uses the local `fs` (about nineteen files under `tools/`, plus `Workspace`, the file pane's
`fileEditing`, review and worktree services) to go through `WorkspaceFs`, and an `ssh`/`wsl` execution
tier next to `host`, `vm` and `docker` in `executionRouter.ts`, still behind `commandPolicy` and the
approvals. In order:

1. `Workspace` and the read-only tools (`read_file`, `list_dir`, `text_search`) on `WorkspaceFs`.
2. Edit tools and the file pane (revision check over `stat` + content hash on the machine).
3. An `ssh`/`wsl` execution tier for shell commands and Git; worktrees run on the machine.
4. The terminal pane opening the shell itself as a tab of its own (today it is a line typed into a local shell).
5. Dev-server preview through `ssh -L` (`forward` in `SshOptions` already builds the argument) with the forwarded loopback port opened in the browser pane.
6. A saved password through the OS credential store and `SSH_ASKPASS`.

Screenshot capture and desktop control stay on this computer.

## Limits

Nothing here was run against a real SSH server or a real WSL distribution: the tests cover argument
building, validation, the file operations over a local shell, and the host's storage, and the
real-app check runs `ssh` against a closed port to see it start in the terminal. Windows was not run.
