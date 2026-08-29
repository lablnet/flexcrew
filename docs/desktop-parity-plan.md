# Plan: Code-workspace parity for the desktop app

Status: in progress. Written 2026-11-25. See "Progress" below for what has shipped.

Fifteen features that Claude Desktop has and FlexCrew does not, in the order they should be built,
followed by seven that go beyond it (sections 16-22).
Sizes are rough estimates (S = days, M = 1-2 weeks, L = 3+ weeks), not commitments.

## Progress

| Section | State | Notes |
|---|---|---|
| 0. Per-session runtime | Shipped | Core `AgentScope`; provider limiter; spending limits; a session host per chat; Code, Cowork, Chat, Design, Diagram, Finance and DataHub chats all work in parallel (Design/Diagram bind their canvas store to each tool call with `DesignCanvasStore.run` / `DiagramStore.run`, Finance binds per chat, a DataHub chat that is not on screen works on its page out of view through `createAgentBrowserBridge`); per-chat Stop; "Maximum running chats" enforced; approvals inbox, per-chat usage, sidebar dots and notification. Calls that act on "the open chat" (`sendMessage`, `editMessage`, `switchMessageVersion`, `interrupt`, `setPermissionMode`, budget Resume/Raise) take the chat's name: a call for a chat that is not open is refused (`openChatGuard.ts`, `staleChat`), and Stop reaches the chat it names. Not done: DataHub saved-template runs (`execute`) still need the pane to show the chat; the VM and desktop-control "others wait and say so" message; calls that switch chats or modes (`switchSession`, `setMode`) are navigation and name no chat. |
| 1. Worktree per chat | Shipped | Toggle on new Code chats, `.worktreeinclude`, branch prefix setting, safe removal on archive and after 30 idle days. The confirmation dialog on archive was checked through the host API and unit tests, not clicked through in the app. |
| 4. Diff pane with comments | Shipped (as a dialog) | Git or snapshot changes, line comments sent as one message, per-file undo. In the real-app check the line is selected by focusing the editor, not by a mouse click. Not a dockable pane yet. |
| 7. `/code-review` | Shipped | Verified findings as a card with Fix this one, Apply fixes, Dismiss; `report_findings` tool. Each finding has Show, which opens the Changes view on its file ("Walk through" opens the view unselected). The `code-review` skill's rubric section (a project or user skill of that name replaces the built-in one) is fed into the review prompt as guidance. |
| 11. Cross-session tools and suggested tasks | Shipped (desktop) | `list_sessions`, `read_session`, `send_session_message` for primary Code and Cowork agents (same kind of chat only, 20 most recent); notes shown as a card the user passes on or dismisses, with a per-chat off switch; `suggest_task` card with Start in a new chat, Do it here, Dismiss. "Start in a new chat" pre-fills the new chat and the user presses Send. The off switch is turned back on from the command palette ("Allow messages from other chats in this chat"). |
| 8. Dev-server preview | Shipped (tools) | `.flexcrew/launch.json` (falls back to `.claude/launch.json`), `preview_start` / `preview_logs` / `preview_stop`, a free port per chat when the configured one is `auto` or held by another chat, `PORT` and `{port}`, stopped with the chat and on quit, auto-verify reminder each turn. The page is opened with `web_browser`. The Tasks pane lists the open chat's dev servers with Stop; there is no preview page pane yet; the command line is quoted for POSIX shells, so Windows was not run. |
| 6. Pull requests, checks, auto-fix, merge when ready | Shipped (adapters tested against recorded output only) | `detectGitHost`, the `GitHostPort`, adapters for GitHub (`gh`), GitLab (`glab api`), Gitea/Forgejo/Codeberg (`tea api`), Azure DevOps (`az repos pr`, with the organisation, project and repository taken from the remote) and Bitbucket Cloud (REST through `curl`; the access token comes from `BITBUCKET_ACCESS_TOKEN` and travels on curl's stdin config, never in an argument; Bitbucket cannot merge by itself, so no merge when ready). Push then create with an editable title and description ("Draft with assistant"), checks summary, opt-in auto-fix (3 tries, collaborators only on GitHub, logs fenced as untrusted), merge when ready where the host has it (GitHub squash, GitLab, Gitea, Azure auto-complete), push-and-open-page for every other host. A self-hosted server FlexCrew cannot name is asked about once in the bar (`SELECTABLE_HOST_KINDS`, saved in the `gitHostKinds` preference, used as `knownHosts`). Also shipped: Bitbucket Server / Data Center (REST 1.0 over curl), pasting a Bitbucket token in the bar (system keyring; the environment variables still work), review comments on Gitea/Azure/Bitbucket and failed pipeline logs on Bitbucket. Also: GitLab review comments (members with Developer access trusted), failed logs on Gitea Actions and Azure builds, and an opt-in setting that archives a chat when its pull request merges. Not done: failed-check logs on Bitbucket Server (its builds live on a CI server) (a merged or closed pull request ends auto-fix with a notice), monitoring a chat that is not open. **Real hosts**: the GitHub adapter's read paths (status, find pull request, checks, review comments, issues) were run read-only against github.com with the signed-in `gh`; creating, merging and auto-fix there, and every GitLab, Gitea, Azure DevOps and Bitbucket call, were not run against a real server (unit tests with a fake CLI runner: `hostAdapters.test.ts`, `gitHost.test.ts`); their real output shapes follow each tool's documented JSON and may need small fixes. |
| 22. Test results | Shipped | The agent's `run_tests` reads Vitest/Jest JSON, JUnit XML, TAP and the usual text output of Vitest, Jest, pytest and `go test`; failed tests appear in the findings card with file and line, "Fix this one", "Apply fixes" and "Run failed again". package.json `test*`/`e2e*` scripts are offered by name and `"tests"` entries in `launch.json` (`run_tests` takes a `name`). **Tests pane** (dock pane, Code chats; palette "Dock the test results beside the chat"): the user picks one of those commands and runs it (`TestRunManager` in core, one run per chat over the pipe adapter with the terminal's allowlisted environment, 15-minute cap, Stop), sees pass/fail, counts, duration and each failed test with its file and line (click opens the file when it is inside the project), "Fix this one" / "Fix all" send ordinary messages through the chat's queue, the end of the output is shown when no format could be read. A run starts only from the pane's click (`tests:run`); it belongs to its chat and stays when another chat is opened; refused in remote chats and non-Code chats. Not done: running a single failed test again from the pane (the card's "Run failed again" asks the assistant); test history across runs; Windows was not run. |
| 21. Start from an issue | Shipped (GitHub, GitLab) | `listIssues` / `getIssue` on the port, a picker in the command palette ("Start from an issue…"), a new Code chat in a worktree on `<prefix>/<number>-<slug>`, the issue pre-filled as untrusted content. The `flexcrew://issue?folder=<path>&number=<n>` deep link works (folder confirmed, text only pre-filled). Issue and Race buttons sit next to the Worktree toggle on a Git folder's new chat (they open the palette's dialogs). Not done: an inline issue list on the new chat screen. The picker itself was not clicked through in the app (no network in the test); its hook's host calls and rules are unit tested. |
| 16. Model race | Shipped (first version) | A chat can have its own model (`chat-models.json`); "Race models on a task…" in the command palette starts one Code chat per model (2 to 4), each in its own worktree, with the cost stated first and the running-chat cap enforced; the results view shows state, changed files, lines and usage per model, with Open and Keep this one (archives the others, deletes nothing). Done since: a Race button beside the Worktree toggle. Not done: test results in the comparison (time is shown for a candidate that was seen working); usage is shown only while the chat's runtime is alive (it reads 0 after a restart). The dialog was not clicked through in the app; the host calls behind it were run end to end. The model picker still sets the app-wide default, not one chat's model. |
| 19. Timeline with fork | Shipped (as a dialog) | "Timeline: turns and fork…" in the command palette: one row per turn with the files it changed, that turn's own diff, and Fork from here (new chat with the history up to that turn, in a new worktree holding the files as they were then; the original is untouched). Not done: "rewind to here" from the timeline (`/rewind` is unchanged), a dockable pane. Limits, all stated in the UI: only edits made with file tools are recorded (not shell commands); turns from before this change have no file list; at most 20 snapshots are kept per folder, so forking far back is refused; chats sharing one folder (no worktree) share snapshots. The dialog was not clicked through in the app; the host calls behind it ran end to end. |
| 17. Design versus build | Shipped (first version) | `compare_to_design` renders one design screen and the running local page at the same size in throw-away offscreen windows, returns both pictures and the differing regions (position, size, both average colours), and the chat shows a card with side-by-side and slider views. The screen-to-route mapping is stored in `routes.json` beside the package. Not done: a proactive run after every edit (the turn note only tells the agent to run it); it compares one screen at one viewport; layout-only differences are reported as regions, not as moved or resized elements. |
| 18. Voice and Crew control | Shipped (first version) | Voice: `run_flexcrew_task` takes `new_session` (OpenAI Realtime and Gemini Live schemas, call prompt): the task starts in a new background chat of the same kind in the same folder through `sendMessage` (approvals unchanged), the call stays in its own chat, and the model is told it started, not the result; refused for other chat kinds, remote chats and at the running-chat cap. During a call, "X finished" / "Y needs your approval" is said for chats other than the call's (setting "Tell me during a call when other chats finish"): the chat voice speaks it directly, the live engines are asked to relay a notice marked as not from the user; it waits until FlexCrew is quiet and never approves or answers anything. Crew: presence now carries working/waiting/finished counts (shown under the Crew's name), a short notice when another chat finishes or needs you (setting "Tell me when other chats finish", off during a call because the call voice says it), and approvals of every chat: the one shown is the OLDEST the Crew may answer (`pickShownApproval`, core), named with its chat, the others are counted ("N more requests are waiting in the app"). The Crew's `crew:resolve-approval` route is unchanged (once or deny only, shown approval only, 750 ms arm delay, sensitive kinds main-window only) and now reaches a background chat's approval. Not done: the Crew shows a title only once a chat has one (an untitled chat is "Code chat"); nothing is spoken by the Crew itself outside a call. **The live-voice parts were never run with a real OpenAI or Gemini call**: `new_session` and the Crew were run through the host and the real window (real-app groups `voice-tasks` and `crew`, which calls the Crew's route the way its window does, not through the Crew window itself); the engines' `announce` methods and the hook that feeds them have no automated test. |
| 13. Record a skill | Shipped (first version) | "Record a skill…" in the command palette: Start recording, do the task, say or type what you do (dictation fills the note field; Enter adds it), Done. The focused window is screenshotted (new window or every 4 s, at most 30 frames, 15 minutes) through the Desktop Control helper, observation only. A red always-on-top pill with a Done button shows for as long as recording runs. Blocked and protected apps (`appPolicy.ts`: password managers, Settings, FlexCrew) and windows whose title looks like a sign-in or payment page are not captured; only "something private was in front" is noted. The model drafts a `SKILL.md` from the timeline (screenshots when it can read them, text only otherwise; one repair attempt); you edit it and Save writes `~/.flexcrew/skills/<name>/SKILL.md` (never over an existing skill). Frames live in memory and are dropped when the draft is made or on Cancel. Not done: password-field detection by the accessibility tree (only window titles are screened), the skill-creator skill's own rubric (the prompt carries a short built-in one), clicks and keystrokes in the timeline, a saved skill appearing in a running chat without `/reload-plugins`. **Run against a fake helper only; the real macOS, Windows and Linux helpers were not run**, and dictation into the note field was not exercised in the app. |
| 9. SSH and WSL | Shipped (never run against a real server) | Saved machines (validated), a safe test, an interactive shell in the terminal, and Code chats that work in a folder on a machine: files through `WorkspaceIo`, commands through an `ssh` execution tier, Git there, and now also the five path tools (`file_info`, `create_directory`, `delete_path`, `move_path`, `detect_project_type`), the Changes pane and rejecting a file (`RepoAccess`), the file pane editor (same revision and conflict rules), pull requests (git and the host CLI run on the machine), dev-server preview (the server runs there, its port is forwarded to localhost), a worktree per chat made on the machine, saved passwords (system keyring, `SSH_ASKPASS`, forgotten when the address changes) and a header badge with the machine's name. Details and limits in `docs/remote-sessions.md`. Not done: start from an issue, model race, timeline and fork, the Tests pane and `run_tests`, the machine's shell as its own terminal tab. **Never run against a real SSH server or WSL**: a fake `ssh` runs the commands in a local shell in unit tests and the real-app group `remote-chat` (which also drives the Changes pane, file pane, pull request bar with a fake `gh`, a forwarded dev server and a worktree end to end); authentication, latency, dropped connections and a remote without `readlink -f` were not tested. |
| 2. Dockable panes and split view | Partly | Done: a dock beside the chat in Code and Cowork chats where Changes, Timeline, the terminal, the file viewer (several files as tabs), the browser, the plan, the background tasks and a second chat (writable between two Code chats or two Cowork chats, read only otherwise) can be docked, and a Code chat can work in a window of its own (a sandboxed window bound to its chat by the host), and Plan, Tasks, Chat, the terminal, the file pane, Changes and Timeline can be popped out of the dock into a window (the terminal and the Monaco editors are drawn in the new window's document: xterm measures and observes with that window, and styles the main window adds later, Monaco's own, are copied into the pop-out as they appear and change), and the browser page moves to a window of its own from the pane's own button (the host moves the native page), shown as tabs, dragged into side-by-side or stacked splits, resized and closed; the arrangement is remembered per chat. A tested layout model sits behind the `dockview` library. A Cowork chat can be typed into beside another Cowork chat and in a window of its own (`loadBesideCoworkChat`: its project is read without selecting it, and a project folder the user never allowed is refused because a second host cannot show the question). Not done: attachments and queued messages in the second chat. The calls for the second chat are addressed by chat name (`beside:*`); the open chat's `agent:*` calls still imply the open chat; pop-out panes. Dragging a tab onto a pane's edge (a split, with synthetic drag events) and dragging the divider between two groups (synthetic pointer events) are checked in the real-app test, including that the new sizes are remembered. An approval the second chat raises is drawn in its pane and answered there (checked in the real app); Plan and Tasks can each have a window at the same time (checked). |
| 20. Triggered sessions | Partly | Done: a schedule can run in its own worktree (a fresh Code chat per run), open a draft pull request when done (always a draft, never merged), stop at a time limit, and start from a failed check on a watched branch or a new issue with a label (polled every 5 minutes; GitHub and GitLab). It does not start over a running run or the previous run's open pull request; logs and issue text are fenced as untrusted; options live in `schedule-automation.json` and are edited under "How it runs" in the schedule form. **Verified end to end with real processes, not against a real host's write API**: the real-app group `schedules` drives a run that commits (real `git push` into a local bare repository, `pushInsteadOf` so the remote still reads as GitHub), a draft pull request through the real `nodeCliRunner` with a fake `gh` that records its calls (`pr create ... --draft`, no merge or auto-merge, the description on stdin), a failed check (one run with the job log fenced as untrusted, never a second for the same failure) and a new labelled issue (one run with its text, the issues present at the first look never fire); `triggeredRealProcess.test.ts` covers the same in core. The two read-only trigger observations (`failed-check`, `issue-label`) were also run once against github.com with the signed-in `gh`: the failing check of this repository's own pull request was found; the draft pull request creation was not run against GitHub (it would open a real pull request). Not done: a run still takes over the open chat while it works, like every scheduled run (it is not a background session, and it is skipped while another chat is working); there is no separate budget cap beyond the existing per-chat limits; the form's new fields were not clicked through. |
| 12a. Prompt suggestions | Shipped | Ghost text, Tab to accept, setting to turn off, skipped during calls. Uses the chat's model unless the "Model for suggestions" setting (`provider:model`) names another. |
| 10b. Auto mode | Shipped | Rules, safety-check model (chat model by default, or the "Safety check model" setting), `/auto-log`, evaluation set of 85 commands. The setting is a `provider:model` text field that suggests the models Settings already offers. |
| 15. Deep links | Shipped | `flexcrew://code/new`, `flexcrew://chat/<name>` |
| 14. Screenshot capture | Shipped | Area, window or screen; global shortcut. macOS verified; Windows and Linux use the same Electron APIs but were not run. |
| 5. Editable file pane | Shipped | Auto-save, revision check, Override/Discard |
| 10a. Plan and Accept-edits modes | Shipped | `present_plan`, four-mode menu. `auto` arrives with 10b. |
| 12b. `/context` breakdown | Shipped | Card on desktop, table in the terminal app |
| 3b. Run and Copy on commands | Shipped (desktop) | Code runs on the host, Cowork in the VM. Web sandbox terminal not done yet. |
| 3a. Terminal | Shipped | Real pty (`node-pty`) shown with xterm.js, tabs, Ctrl+C, resize, `read_terminal`. A drawer under the chat that can be docked beside it (section 2). Windows and Linux packaging of `node-pty` was not run. |

## The one thing everything waits on

Today the desktop host runs **one agent at a time**. `main/agentHost/` holds a single `boot`/`config`,
schedules refuse to start while a turn runs, and core keeps per-turn state in module globals:

| Global | File |
|---|---|
| approval handler, project root | `services/agent/approval.ts` |
| current run signal | `services/agent/interrupt.ts` |
| parent agent context (fallback) | `agent/parentContext.ts` |
| session todos | `services/agent/taskTodoRegistry.ts` |
| tool workspace | `tools/base.ts` (`CoreTool._workspace`) |
| Q&A handler, bridges | `services/agent/qa.ts`, `services/bridge/*` |

Parallel sessions, worktrees, split view, cross-session messaging and PR auto-fix all need several
agents alive at once. So step 0 is making that state per session. The web server needs the same
thing (AGENTS.md: "Reuse core only after that state is made per-agent"), so the work pays twice.

**Decided:** one `AgentScope` carried in `AsyncLocalStorage` (the pattern already used by
`withParentAgentContext`, `withToolCancellation`, `withDesktopControlContext`). Every global above
becomes a field of the scope, and the module-level variable stays only as the fallback for the CLI.
A process per session was rejected: it leaves core untouched but forces every bridge (browser,
desktop control, VM, approvals) through a second IPC hop.

## Phases

| Phase | Contents | Depends on |
|---|---|---|
| A. Quick wins | Editable file pane (5), Run/Copy on commands (3b), `/context` card (12b), deep links (15), screenshot capture (14), Plan and Accept-edits modes (10a) | nothing |
| 0. Foundation | Per-session agent runtime, approvals inbox, provider limiter, budgets | nothing |
| B. Workspace | Parallel sessions + worktrees (1), pane layout and split view (2), terminal (3a), diff pane with comments (4) | 0 |
| C. Review and ship | `/code-review` walk-through (7), PR + CI + auto-fix + merge on GitHub, GitLab and Bitbucket (6) | B (diff pane) |
| D. Autonomy | Auto mode classifier (10b), dev-server preview + auto-verify (8), cross-session tools and task cards (11), prompt suggestions (12a) | 0 |
| E. Capture | Record a skill (13) | 14 |
| F. Remote | SSH and WSL sessions (9) | 0, B |
| G. Beyond parity | Model race (16), timeline with fork (19), test pane (22), start from an issue (21), triggered sessions (20), design-versus-build check (17), voice and Crew control (18) | B, C, D |

Phase A can start today and run alongside Phase 0.

---

## 0. Per-session agent runtime (L)

- Core: `agent/scope.ts` with `AgentScope { approvalHandler, runController, todos, workspace, qa, bridges }`
  and `withAgentScope(scope, fn)`. Each accessor (`requestApproval`, `currentToolSignal`,
  `CoreTool.workspace`, `getSessionTodos`, ...) reads the scope first. No behaviour change for the CLI.
- Desktop: `main/agentHost/` becomes a `SessionHostRegistry` (`Map<sessionName, SessionHost>`). A
  `SessionHost` owns one booted agent, its turn state, queue hooks and pending approvals. Every
  `agent:*` IPC call and event carries `sessionName`; `pushState` becomes per session.
- Renderer: `useAgentTurn` and the message queue are keyed by session (the queue already is). The
  sidebar shows a running indicator per chat.
- Every mode runs in parallel, not only Code, Cowork and Chat. The per-chat pieces already exist
  (DataHub tabs are scoped per chat in `browserTabs.ts`, Design and Diagram keep one document per
  chat, Finance binds a snapshot per session); what must change is the code that assumes "the"
  active chat: `withDataHubBrowserContext`, `withFinanceContext`, the Design/Diagram store loaders
  and the desktop-control session. Each gets the session from `AgentScope`.
- No fixed cap on running sessions. A "Maximum running sessions" setting (default 8) protects the
  machine; shared single resources are queued, not refused: one VM (commands from several Cowork
  chats are serialised by the existing request ids) and one physical mouse/keyboard for desktop
  control (one chat holds it at a time, the others wait and say so).
- **Approvals inbox.** A chat that is not on screen must not stall silently. `SessionHostRegistry`
  exposes every pending approval and question; the rail shows a count and an inbox lists them by
  chat. The inbox is only a view: answering uses the same dialog and the same `approvalPolicy.ts`
  rules, and no new approval path is added. An OS notification fires when a background chat starts
  waiting.
- **Provider limiter.** Several agents on one API key will hit rate limits. Core
  `services/llm/providerLimiter.ts`, keyed by provider and credential: a concurrency cap, honours
  `Retry-After`, backs off with jitter. The host owns one instance and injects it into each
  `AgentScope` (no new global). A waiting chat says "Waiting for the provider's rate limit".
- **Budgets.** Optional per-session and per-day limits (tokens or cost) in Settings. Reaching one
  pauses the session before its next model call with Resume and Raise limit; the message queue is
  held, never dropped. Usage per chat is shown in the sidebar and in `/context`.
- Tests: two scoped agents running interleaved turns never see each other's approvals, signals,
  todos or workspace; Stop in one leaves the other running. The limiter never exceeds its cap and
  a paused session keeps its queued messages.

## 1. Parallel sessions, each in its own Git worktree (M, after 0)

- Extend `services/worktree.ts` into `services/worktree/`: create at
  `<repo>/.flexcrew/worktrees/<session>` on branch `<prefix>/<slug>` (prefix is a setting), copy
  gitignored files listed in `.worktreeinclude`, report dirty state, remove.
- New chat screen gets a "Worktree" toggle (off by default, hidden for folders without Git).
- Cleanup: on archive, and 30 days after last use. Never delete a worktree with uncommitted or
  unpushed work without a confirmation that lists what will be lost.
- Tests against a real temp repo: create, include file copy, dirty detection, refuse-to-delete.

## 2. Split view, window per session, draggable and pop-out panes (L, after 0)

- Pure layout model in `renderer/src/lib/layout/paneLayout.ts` (a tree of splits and tab groups;
  move, resize, close, serialise), persisted per session with `createPersistedFlag`-style helpers.
- Panes: Chat, Changes, Terminal, Files, Browser, Plan, Tasks. Each is a thin component fed by a hook.
- Rendering: the `dockview` library (decided) provides drag, dock, tab groups and pop-out windows.
  Our layout model stays the source of truth and is mapped to dockview's serialised layout, so the
  library can be replaced without touching the panes. Theme it through the existing CSS variables;
  no hard-coded colours.
- Split view: two sessions side by side in one window. New window: `windowRegistry` learns a
  `session` window kind; IPC trust scope stays `app`. Pop-out pane: same mechanism with a single pane.
- Shortcuts in `useGlobalShortcuts`: toggle diff, terminal, browser; close focused pane.

## 3. Integrated terminal (M) and Run/Copy in chat (S)

**3a. Terminal pane.** `main/terminal/terminalService.ts` owns `node-pty` processes (one per tab,
capped per session); renderer uses `xterm.js`. `node-pty` is a native module (decided): rebuild it
for Electron like `better-sqlite3`, mark it external in `electron.vite.config.ts`, and add it to the
packaging and CI matrix for macOS, Windows and Linux. The shell starts in the session's folder or worktree
with an allowlisted environment (`pickEnvironment`), never `process.env`. This is the *user's*
terminal, so it is not wrapped in the protected shell; the agent does not type into it. A
`read_terminal` tool lets the agent read recent output, returned through `untrustedPageContent`.
Killed on chat close and quit (same lifetime rules as `app_control`).

**3b. Run and Copy on commands in chat.** `CodeBlock` (`packages/ui/src/chat/components/`) shows
Copy on every block and Run on single-line blocks tagged `bash`/`sh`/`zsh`. Run is a new optional
`ChatHostApi.runCommand`: desktop opens the terminal pane and runs the line there; in Cowork it runs
in a VM shell tab, starting the VM first when it is not running (the button shows "Starting…" and
then runs; if the VM cannot start, the reason is shown and Copy remains); on the web it runs in the
chat's sandbox terminal. A command
runs only on the user's click, never automatically. Add the matching rule to the Code and Cowork
role prompts ("put a command the user should run in its own `bash` block"). Ship Copy plus
"Run" (opening a minimal terminal drawer) in Phase A, then move it into the pane in Phase B.

## 4. Diff pane with line comments (M, after 2)

- Core `services/review/changes.ts`: the session's changes as file diffs. Git folders: diff against
  the session's base commit. Other folders: from `editSnapshots`.
- `ChangesPane` uses Monaco's diff editor (already bundled). Hover a line, add a comment; comments
  are kept in `lib/reviewComments.ts` and submitted together.
- Submitting sends one message through the existing queue: each comment with `file:line`, the quoted
  lines and the note. No new agent path.
- Accept/reject per file maps to the existing edit-snapshot undo.

## 5. Editable file pane with auto-save (S)

- `FileViewerModal` already uses Monaco with `readOnly: true`. Move the logic into `useFileEditor`
  and add `files:write` IPC, validated in the host: path inside the workspace scope after symlinks,
  not ignored, not a protected skill path, size cap.
- Each save sends the revision it was based on (mtime + hash). If the file changed on disk the save
  is refused and the user picks Override or Discard.
- Auto-save (debounced, on by default) with a manual Save/Cancel mode. Saves record an edit snapshot
  so `/rewind` still works. `.flexcrew/` settings files stay view-only.

## 6. Create PR, CI status, auto-fix, merge when ready (L, after 4)

- Core `services/git/pullRequests.ts` behind a `GitHostPort` (`createPullRequest`, `getChecks`,
  `listReviewComments`, `getFailedLog`, `enableAutoMerge`). One adapter per host (decided), chosen
  from the `origin` remote URL by a pure `detectGitHost`:
  - **GitHub:** the `gh` CLI (`commands/review.ts` already depends on it).
  - **GitLab:** the `glab` CLI (merge requests, pipelines), including self-hosted hosts.
  - **Bitbucket Cloud:** its REST API with an app password or access token stored through the
    existing credential store (OS encryption); there is no first-party CLI.
  - **Bitbucket Server / Data Center:** its own REST API (different from Cloud) with a token.
  - **Azure DevOps:** REST API with a personal access token (pull requests, build status).
  - **Gitea / Forgejo / Codeberg:** their GitHub-style REST API with a token.
  - **GitHub Enterprise and self-hosted GitLab:** the same `gh` / `glab` adapters; an unknown
    remote host asks the user once which kind of server it is and remembers the answer.
  - **A host with no API we know:** plain `git push`, then open its "create pull request" page in
    the browser. This is the only case without CI status, auto-fix or merge, because there is
    nothing to call; adding a host later is one new adapter behind the same port.
  Plain git cannot create a PR or read CI on any host; it only pushes the branch, which is why each
  host needs its own adapter. Clear message when a CLI is missing or signed out.
- Create PR: push (existing `git_push` approval) then the adapter's create call; title and body
  drafted by the agent, shown for edit before sending.
- Status: poll the adapter's checks from `main/git/prMonitor.ts`; show in the Changes pane header.
- Capabilities differ per host (`GitHostPort.capabilities`): auto-merge and merge queues are not the
  same on all three, so the UI offers only what the host supports.
- Adapter tests use recorded CLI/API responses; one manual round trip per host before release.
- Auto-fix (opt-in per PR): on a failed check or a new review comment, enqueue a message to that
  session with the failing log excerpt. Only comments from collaborators count. Cap attempts (3),
  then stop and notify. CI logs and comments are untrusted content.
- Merge when ready: the host's auto-merge (GitHub `gh pr merge --auto`, GitLab "merge when pipeline
  succeeds", Bitbucket where the plan allows it), only when the user turns it on; never by the agent.
- Auto-archive the chat when its PR merges (setting).

## 7. /code-review with walk-through and "Fix this one" (M, after 4)

- Core `services/review/findings.ts`: `Finding { file, line, severity, summary, failureScenario }`.
  The review role gets a `report_findings` tool so results are structured, not parsed from prose.
- `/code-review` reviews the session's diff (or a PR number), then verifies each finding once
  before reporting to cut false positives.
- Desktop: a findings card grouped by file; "Walk through" steps through them in the Changes pane;
  each has "Fix this one" (enqueues a message naming that finding) and Dismiss; "Apply fixes" sends
  all open ones. The built-in `code-review` skill supplies the rubric.

## 8. Dev-server preview with auto-verify (M, after 0)

- `.flexcrew/launch.json` (`name`, `command`, `args`, `port`, `cwd`, `env`, `url`, `autoVerify`).
  Also read `.claude/launch.json` when ours is absent, so existing projects work.
- Core `services/preview/devServers.ts`: start through `protectedCommand`, wait for the port
  (`waitForPort`), keep bounded logs, stop on chat close. Tools: `preview_start`, `preview_logs`,
  `preview_stop`. Starting a server uses the `shell` approval.
- Ports per session: two worktrees of one project would both ask for the same port. `port` may be
  `"auto"`, and it is treated as auto whenever the configured port is already held by another
  session. `devServers` picks a free loopback port and passes it as the `PORT` variable and as a
  `{port}` placeholder in `args` and `url`. If the command ignores both and still binds the fixed
  port, the failure names the session that holds it.
- The page is shown and driven with the existing `web_browser` background browser (local addresses
  already need approval there); Electron apps use `app_control`.
- Auto-verify: after a turn that edited files in a project with a running preview, the Code role
  rule tells the agent to reload, check console and network, and screenshot. On by default,
  `autoVerify: false` turns it off.

## 9. SSH and WSL sessions (L, last)

- The blocker: filesystem tools use local `fs` through `Workspace`. Introduce a `WorkspaceFs` port
  (read, write, list, stat, watch) and an `exec` port; local is the first adapter.
- SSH adapter: the system `ssh` with a control socket (reuses the user's keys, agent and
  `~/.ssh/config`, including jump hosts). Passwords and key passphrases are supported too: typed
  when asked, or saved in the OS-encrypted credential store and supplied through `SSH_ASKPASS`
  (never on a command line, never in a file). Saved connections live in Settings. Remote commands
  still pass `commandPolicy` and approvals. Add `'ssh'` and `'wsl'` to `ExecutionTier`.
- WSL adapter: `wsl.exe -d <distro>` for exec and files.
- Remote sessions get the full feature set, with nothing left read-only:
  - chat, edit, shell, git, worktrees, PR flow and `/code-review` run on the remote machine;
  - the terminal pane opens a remote shell (pty over the same connection);
  - the file pane is editable (writes go through `WorkspaceFs` with the same revision check);
  - dev-server preview and auto-verify work through an SSH port forward: the server runs remotely,
    the forwarded loopback port is opened in the local browser pane;
  - `app_control` works for apps started remotely with a debugging port, through the same forward
    (Chromium/Electron running headless or on the remote display);
  - skills, plugins and MCP config are read from the remote home for that session.
  Only things that are physically local stay local: screenshot capture and desktop control act on
  this computer, not the remote one.
- This goes further than Claude Desktop, whose SSH sessions have no browser tools, no auto-verify
  and a view-only file pane.
- Write a short design doc first; it touches every filesystem tool.

## 10. Plan, Accept-edits and Auto modes (S + M)

**10a. Plan and Accept-edits (S).** `PermissionMode` grows from `ask | act` to
`ask | accept-edits | plan | auto | act`. Decisions stay in `services/agent/approvalPolicy.ts`:
accept-edits auto-approves `file_write`, `file_edit`, `dir_create`, `path_move`; plan blocks every
write and shell tool and adds `present_plan`, which shows the plan for approval and then switches
mode. Sensitive kinds (`app_control`, `web_browser`, `skill_network`, ...) always ask in every mode.

**10b. Auto mode (M).** `services/agent/autoClassifier.ts` decides shell and network actions:
deterministic rules first (read-only allowlist, existing blocklist), then a small-model call that
sees the command, the folder and the user's request and answers allow / ask. Anything unclear, any
classifier error and every sensitive kind falls back to asking. Log each decision for the user.
The classifier model is a "Safety check model" setting. It defaults to the chat's own model, so
Auto mode works immediately with every provider (cloud, Ollama, OpenAI-compatible, local CLI), and
the user may pick a different one (so an Ollama chat can use a cloud checker, or the reverse). The
setting explains that commands are sent to that model. A model that cannot give a usable answer
simply causes more questions, never a silent allow.
Needs an evaluation set of safe and unsafe commands before it ships.

## 11. Cross-session tools and suggested-task cards (M, after 0)

- Tools for primary Code/Cowork agents: `list_sessions`, `read_session` (recent messages),
  `send_session_message`. Scope: the 20 most recent chats of the same project.
- A message from another session arrives as a card naming the sender and is marked as not from the
  user; it can never answer an approval. A per-chat setting refuses inbound messages.
- `suggest_task` tool renders a card: Start (new session, optional worktree) or Do it here.

## 12. Prompt suggestions (S) and /context breakdown (S)

- Suggestions: after a turn ends, `askSideQuestion` on a small model proposes the next prompt;
  shown as ghost text in the composer, Tab accepts. Setting to turn it off; skipped during calls.
- `/context`: core `commands/context.ts` and `getContextUsage` exist. Add a per-category breakdown
  (system prompt, tools, skills, files, messages) and render it as a card in desktop.

## 13. Record a skill by doing the task while narrating (L, after 14)

- Recorder in `main/skillRecorder/`: periodic screenshots plus focused-app changes (reusing the
  desktop-control capture helper) and narration through the existing dictation pipeline.
- On Done, the agent turns the timeline into a draft `SKILL.md` using `skill-creator`; the user
  reviews and edits before it is saved to `~/.flexcrew/skills/`. Nothing is saved automatically.
- Recording shows a visible indicator, excludes password fields and blocked apps
  (`desktopControl/appPolicy.ts`), and the raw capture is deleted after the draft is made.
- macOS, Windows and Linux together: the capture helpers (`native/desktop-control/`) and speech
  helpers (`native/voice-stt/`) already exist for all three. (Claude Desktop records on Mac only.)

## 14. Screenshot capture into chat (S)

- `main/capture/screenCapture.ts`: `desktopCapturer` for windows, a transparent overlay window for
  a dragged region. Global shortcut plus a composer button.
- The image is staged through the existing `attachments:stage-blobs` path (size caps apply).
- Only the trusted app frame may request capture (`displayCapturePolicy.ts`); the first use explains
  the macOS Screen Recording permission.

## 15. Deep links (S)

- Register `flexcrew://`. Pure parser in `lib/deepLinks.ts`: `flexcrew://code/new?folder=…&q=…`
  and `flexcrew://chat/<name>`.
- The prompt is only pre-filled, never sent. A folder must exist and the user confirms it before it
  becomes the workspace. Unknown routes and over-long values are rejected.
- Handle `open-url` (macOS) and the existing `second-instance` handler (Windows/Linux).

---

# Beyond parity

Sections 16-22 are not in Claude Desktop. They reuse what FlexCrew already has (many providers,
Design mode, voice and Crews, schedules) on top of the workspace built above.

## 16. Model race (M, after 1)

- The new chat screen gets "Race": pick two to four models. One worktree session per model is
  created with the same first message, linked by a race group. Pure rules (cap, group state, which
  session won) live in core `services/race/raceGroup.ts`.
- Before starting, show that the task will be paid for once per model. Race sessions count toward
  "Maximum running sessions" and the budgets, and their approvals arrive in the approvals inbox.
- Compare view: one column per model with changed files, diff size, test result (when a test
  command exists, see 22), time and cost. Any candidate opens in the Changes pane.
- "Keep this one" keeps that session and archives the others. Archived worktrees follow the
  cleanup rules of section 1; nothing is deleted at that moment.

## 17. Design-versus-build check (M, after 8)

- For a Code chat started by "Code it": a `compare_to_design` tool renders the artboard from the
  handoff package's `prototype.html` in the background browser and screenshots the running preview
  at the same viewport size.
- Core `services/design/designCompare.ts` is deterministic: it returns the regions that differ
  (position, size, colour) and never a pass/fail, because fonts and live data always add noise.
  The agent receives both images and the regions and decides what to fix.
- Which screen matches which route is asked once and stored beside the package (`routes.json`).
- Desktop shows a card with side-by-side images and an overlay slider. Runs as part of
  auto-verify for handoff chats; `autoVerify: false` also turns this off.

## 18. Voice and Crew as the control surface (M, after 0 and 11)

- `run_flexcrew_task` gains "in a new session", which uses the same path as the `suggest_task`
  Start button. It still goes through `sendMessage` and never bypasses approvals.
- `voicePresenceBus` carries a short per-session status. The Crew shows how many chats are running
  or waiting, and says when one finishes or needs the user (a setting; during a call it is spoken
  by the call voice).
- Crew approval rules do not change. With several chats, "the approval currently shown" is the
  oldest inbox entry that `canAnswerFromCrew` allows; everything else tells the user to open the
  app. Keep `CREW_ALLOWED_CHANNELS` and `preload/crew.ts` in sync.

## 19. Timeline with fork (M, after 1 and 4)

- A Timeline pane: one row per turn with the files it changed; selecting a row shows that turn's
  diff through `services/review/changes.ts`.
- Actions per row: view diff, rewind to here (the existing `/rewind`), and **fork from here**: a new
  session whose history is the active path up to that turn, in a new worktree holding the files as
  they were at that turn. The original chat is untouched.
- Fork rules stay in core beside `conversationBranches.ts`; the pane only calls them.

## 20. Triggered sessions (M, after 1 and 6)

- A schedule may "run in a new worktree session" and "open a draft pull request when done".
  Triggers: time (existing), a failed check on a watched branch (from `prMonitor`), and a new issue
  with a chosen label (after 21).
- Each run is a fresh, unattended session. Its permission mode is fixed by the schedule; anything
  that needs an explicit decision waits in the approvals inbox and is never approved automatically.
- A trigger does not start while its previous run is still open, each run has a time and budget
  cap, pull requests are drafts, and a triggered session never merges.
- Trigger payloads (CI logs, issue text) are untrusted content.

## 21. Start from an issue (S, after 6)

- `GitHostPort` gains `listIssues` and `getIssue` behind a capability flag; hosts without an issue
  API do not show the feature.
- An issue picker on the new chat screen and in the command palette. Choosing one creates a
  worktree on `<prefix>/<number>-<slug>` and pre-fills the first message with the issue title and
  body, attached as untrusted content. The user sends it.
- The pull request body links the issue in the host's own closing syntax.
- Deep link: `flexcrew://issue?url=…`, with the same rules as section 15.

## 22. Test pane (M, after 2 and 7)

- Test commands come from `test` entries in `.flexcrew/launch.json`, or are offered from the
  project's scripts the first time.
- Core `services/testing/testRuns.ts` runs them through `protectedCommand` (the `shell` approval)
  and reads results with one adapter per format: JUnit XML, Vitest/Jest JSON, TAP. Unknown output
  is shown raw.
- A `run_tests` tool returns the same structured result, so the agent and the pane share one run.
- The pane lists failures with `file:line` and message and reuses the findings card: "Fix this
  one", "Fix all", "Run failed again". Test output is untrusted content.

---

## Cross-cutting rules

- Thin UI: every pane is markup over a hook; rules live in `lib/` or core services with tests.
- Anything read from a terminal, CI log, PR comment, other session or web page is untrusted content.
- New approval kinds go only in `approvalPolicy.ts`.
- Each feature ends with a short section in `AGENTS.md` and a user-facing page in `docs/`.

## Decisions (2026-11-25)

| Question | Decision |
|---|---|
| Foundation | In-process `AgentScope`, not a process per session |
| Pane layout | `dockview` from the start |
| PR hosts | GitHub, GitLab, Bitbucket Cloud and Server, Azure DevOps, Gitea/Forgejo, plus self-hosted GitHub/GitLab |
| Auto mode classifier | A "Safety check model" setting that defaults to the chat model |
| Scope | Complete, no reduced first version: every mode in parallel, full remote sessions, all three platforms |
| Terminal | `node-pty` native module |
| SSH sign-in | Keys, agent, and passwords (typed or saved in the OS-encrypted store) |
| Parallel-session gaps | Approvals inbox, provider limiter and budgets are part of step 0; dev-server ports are assigned per session |
| Beyond parity | Sections 16-22 are in the plan. A phone or web remote for desktop sessions is left out as a project of its own |

## Limits that remain, and why

These are not scope cuts; they cannot be removed by more work.

- A Git host with no API can only get push plus a browser link.
- One VM and one physical mouse/keyboard are shared, so chats take turns on them.
- Screenshot capture and desktop control act on this computer even in a remote session.
- "Maximum running sessions" stays a setting, because each running agent uses memory and tokens.
- A model race costs one full run per model; the compare view cannot make that cheaper.
- The design-versus-build check reports differences, not a verdict: fonts and live data differ
  between a prototype and a running app.
