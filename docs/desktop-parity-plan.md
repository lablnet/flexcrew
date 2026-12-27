# Desktop code-workspace parity: what is left

All 22 items of the original plan are built (see `AGENTS.md` for how each works and `docs/code-workspace.md` for what users see; the earlier version of this plan is in Git history). This file lists only what is **not done**, as a starting point for a follow-up branch.

## 1. Never run against the real thing

These pass with fakes (a fake `ssh`, fake CLI output, a fake model server) and need a manual check with real accounts or machines.

- [ ] SSH and WSL: a real server, real passwords and key prompts, a real dev-server forward.
- [ ] GitHub write paths: create a pull request, merge when ready, auto-fix (only read calls were run against github.com).
- [ ] GitLab, Gitea, Azure DevOps, Bitbucket Cloud and Bitbucket Server: every call (output shapes follow each tool's docs and may need small fixes). This includes the new review comments and failed-log readers.
- [ ] Triggered runs: the draft pull request and event triggers against a real host.
- [ ] Voice: OpenAI Realtime, Gemini Live, cloud dictation and read-aloud with real keys; the Crew's spoken notices.
- [ ] Record a skill: a real screen helper (only a fake one was run).
- [ ] Windows and Linux: `node-pty` packaging, the terminal, the Tests pane, dev-server preview, screenshot capture, out-of-view browser parking.

## 2. Features still to build

**Runs and chats**
- [ ] Triggered runs take over the open chat; they should run in a background host without touching what you are looking at.
- [x] A chat that is working in the background shows its running turn (the steps so far and the text being written) when it is opened.
- [ ] `sessionName` on every `agent:*` call; `switchSession` and `setMode` are navigation and do not name chats.
- [ ] VM and desktop-control: say that other chats wait for their turn.
- [ ] Monitoring the pull request of a chat that is not open.

**Remote chats**
- [ ] The machine's shell as a terminal tab.
- [ ] A worktree for a chat that has already started.
- [ ] Edit snapshots for edits made by commands on the machine (the timeline only knows file-tool edits).

**Pull requests**
- [ ] Failed-check logs on Bitbucket Server (its builds live on a separate CI server).

**Smaller**
- [ ] Dev-server preview page pane (the page opens in the browser pane only).
- [ ] The chat beside another chat has no slash commands (by design; revisit if wanted).
- [ ] Record a skill: sign-in detection uses window titles and app names only.

## 3. Test and tooling debt

- [ ] Order-dependent real-app groups: `parallel` fails after `screenshots` (also before this work), `crew` after `voice-tasks`, `layout` in the sequence `new-chat,layout,pull-request`. Each passes alone; make each group set up what it needs.
- [ ] `pnpm audit --prod` reports about 90 advisories (3 critical, 50 high, e.g. `dompurify` through `monaco-editor`). Upgrade the ones that are safe and check the app still builds.
- [ ] Run the whole real-app suite in one go on the follow-up branch before merging.

## 3b. Done since this list was written

- A nested chat can start with a copy of the conversation it was started from.

## 4. Decided not to do

- "Rewind to here" in the Timeline only restores files (with backups); it never rewrites a chat's history. Rewind on a reply goes back in the conversation the same way: it edits the next message, so what came after is kept as another version and nothing is thrown away. "Fork" on a reply copies the conversation into a new chat.
- Pull-request push, create and merge happen only from a user's click, never from a tool or a triggered run (triggered runs open drafts only).
- A chat in its own window has no `DesktopChatHost` (cards, Run buttons, file links): those need `window.agentApi`, which that sandboxed window deliberately does not have.

