# Tool Execution & Hook System

This document outlines how tools are registered, wrapped, and executed, and how the hook system integrates to provide logging, file snapshots, and external callbacks.

## Tool Execution Flow

```mermaid
graph TD
    Graph[LangGraph Runtime] -->|1. Triggers Tool Call| WT[Wrapped Tool Invoke]
    WT -->|2. Check if Edit Tool| Snap[Capture File Edit Snapshot]
    WT -->|3. Trigger Pre-Tool Callback| HookManager[HookManager / pre-tool hook]
    WT -->|4. Trigger Host Start Hook| HostStart[onToolStart callback]
    WT -->|5. Execute Tool Logic| Orig[Original Tool.invoke]
    Orig -->|6. Return Tool Result| WT
    WT -->|7. Trigger Host End Hook| HostEnd[onToolEnd callback]
    WT -->|8. Trigger Post-Tool Callback| HookManager2[HookManager / post-tool hook]
    WT -->|9. If Edit Tool| PostEdit[HookManager / post-edit hook]
    WT -->|10. Return Result| Graph
```

---

## 1. Tool Gathering & Registration

Tools are configured dynamically inside [createAgentGraph()](../packages/core/src/agent/graph/builder.ts):
* **Core Tools:** Resolved by calling `getAllTools(allowedTools, disallowedTools)` from the base tools registry.
* **Extra Tools:** Passed directly during agent instantiation (such as subagent tools).
* **MCP Tools:** Dynamically retrieved from external Model Context Protocol hosts via the `agent.mcpTools` array.
* **Orchestration Tools:** `spawn_subagent`, `message_subagent`, `delegate_to_agent`, `delegate_to_cowork`, `delegate_to_coding`, `plan_task`, `present_plan`, `update_todos`.
* **Cowork Tools:** `organize_folder`, `export_deliverable`, `create_document`, `create_spreadsheet`, `create_presentation` (Cowork role).

When an agent has many connector or plugin tools, or the model's context window is small, the model first sees only their names and one-line descriptions and loads what it needs with `load_tools`. Loaded tools run through the same wrapper and approvals.

Per-role allowlists: [roles.ts](../packages/core/src/agent/roles.ts). See [guardrails.md](guardrails.md).

---

## Shell Execution Routing

Foreground shell commands route through a single pipeline in `packages/core/src/execution/`:

```mermaid
flowchart TD
    Tools["Shell tools"] --> CTX["toolContext.executeToolCommand()"]
    CTX --> EC["executionRouter.executeCommand()"]
    EC --> POL["commandPolicy.evaluateCommandPolicy()"]
    EC --> TIER["resolveExecutionTier(config)"]
    TIER --> HOST["hostExecutor — Build / coding"]
    TIER --> VM["vmExecutor — Cowork"]
    TIER --> DOCK["dockerExecutor — when set to docker"]
    TIER --> SSH["remoteExecutor — chat on another machine"]
```

| Tool | Used by | Tier (default) | Approval |
|------|---------|----------------|----------|
| `run_shell` | Build, test-runner (blocked for the Cowork primary agent) | **host** | Yes |
| `start_background_task` | Build (not Cowork) | **host only** | Yes |
| `sandboxed_run` | Build, Cowork, test-runner | **vm** (docker when the agent's tier is `docker`) | No |
| `run_tests`, `lint`, `typecheck`, `run_project_script` | Build, test-runner (blocked in Cowork) | **host** | Yes |
| `dependency_audit` | Build, Cowork | **host** (Build) / **vm** (Cowork) | Yes |
| `parse_diagnostics` | Build, review, Chat, Cowork | **host** / **vm** (Cowork) | Yes |

Entry points:
- [executionRouter.ts](../packages/core/src/execution/executionRouter.ts) — `executeCommand()`, policy, tier switch
- [toolContext.ts](../packages/core/src/execution/toolContext.ts) — `resolveToolAgentConfig()`, `executeToolCommand()`, `formatWorkflowCommandResult()`

| Mode / role | Default tier |
|-------------|--------------|
| Build / `coding` | `host` |
| Cowork / `cowork` | `vm` |
| `sandboxed_run` | `vm` (unless the agent's tier is set) |
| Chat on another machine | `ssh` (always, whatever else is set) |

Command policy blocks dangerous patterns before execution. See [vm_execution.md](vm_execution.md) and [guardrails.md](guardrails.md).

### Background shell commands

`start_background_task` and the `run_in_background` option on `run_shell`, `run_tests` and `run_project_script` share host-only and command-policy checks in `tools/workflow/longCommand.ts`. Cowork, SSH/WSL, VM and Docker chats cannot start local background commands. The standalone tool requests `shell` approval after its policy check; the other tools use their existing approval before starting the command. Plan mode and saved deny rules still block execution, while Auto and Act mode use the normal approval rules. A foreground host command that is already running when its time limit expires can be handed over without another approval or start.

### Background browser (`web_browser`)

`web_browser` lets the agent use FlexCrew's in-app browser without interrupting the user: the browser pane does not open and nothing takes focus. It is not a second browser. Each chat has one browser page; the agent works on it out of view, and when the user opens the Browser pane they see that same page, in the state the agent left it. Closing the pane sends it out of view again without stopping the agent. With Connected Chrome selected in Settings, it works in the agent's tab in the user's own Chrome instead (see "Which browser" below).

| Action | What it does |
|--------|--------------|
| `open` | Loads an http or https address. The first page in a chat and every local address ask for approval. |
| `snapshot` | Structured page content with element refs and a `snapshot_id`. |
| `screenshot` | PNG of the viewport. |
| `click`, `type` | Act on an element by ref (with its `snapshot_id`) or CSS selector. |
| `scroll`, `wait`, `back` | Scroll by pixels, pause, go back. |
| `console`, `tabs` | Recent console messages; open tabs. |
| `show` | Opens the Browser pane on the page for the user. |

How a page works out of view: while the pane is closed, the page's view is held in a separate window that is not shown. A page in a hidden window is not painted, so while a command runs that window is exposed at 1% opacity, click-through and not focusable, then hidden again. Opening the pane moves the view into the app window; closing it moves it back. The simpler alternatives do not work: capture hangs in a never-shown window, fails for a window positioned off-screen, and off-screen rendering cannot later be shown to the user.

Rules:

- **Control.** The agent holds the page from its first action until its turn ends. If the user presses Take control, the agent's next action waits until they give it back; a click, typing or scroll that was waiting is then not performed, and its result says `control: "returned"` with a fresh snapshot. Stop frees the page, so the next message can use it at once. The agent's tab in the user's own Chrome follows the same rules.
- **Which browser.** With Connected Chrome chosen in Settings → Browser & network, both browser tools work in the agent's tab in the user's own Chrome, whether the pane is open or not. Approvals for the built-in browser do not count for Chrome and the question says it is the user's own Chrome. If Chrome is not connected the action fails; it never moves to the built-in browser by itself.
- **Approval.** `web_browser` is a sensitive approval kind: the first page a chat opens, and each address on this computer or a private network, is confirmed by the user and never remembered or auto-approved. Public sites after the first open do not ask again.
- **Local network.** An address counts as local by its name (`localhost`, single-label names, `.localhost`, `.local`, `.internal`, `.lan`, `.home.arpa`), by its literal form (private, loopback, link-local and metadata ranges, however spelled), or because its name resolves to one. While a page is out of view, every request it makes (sub-resources, fetches, redirects) to a local host the user did not approve is cancelled. A page the user is viewing in the pane is not filtered.
- **Same browser, same profile.** The page uses the browser profile selected for the chat's pane, so sign-ins made in the pane are available to the agent and the other way round. Remote pages get no preload, Node or IPC; permissions and downloads are refused.
- **No secrets, no scripts.** The agent cannot run JavaScript in the page through this tool and is told never to type credentials. A sign-in or CAPTCHA opens the pane for the user and waits until they continue.
- **Always visible to the user.** While a page works out of view, a chip in the chat header says so; Show opens the pane.
- **Stop** ends the running browser action; the page stays open.
- **Availability.** Primary Code and Cowork agents, desktop only. Web apps go here; Electron apps go to `app_control`.

Current limitations: a page working out of view has no entry in the Tasks pane, and the out-of-view presentation is verified on macOS only, not on Windows or Linux.

### Host shell sandbox (macOS)

Host commands are wrapped by `protectedCommand` so private skill packages cannot be read by anything the agent runs. On macOS the wrapper is a Seatbelt profile built in `execution/seatbeltProfile.ts`:

- **Deny by default.** Only listed operations are allowed: running programs, reading and writing files, network, and a few system queries. An allow-by-default profile can be escaped: for example, `open` starts an app outside the sandbox, and renaming a parent folder moves the private files out of reach of the rules.
- **Private folders.** Reads and writes under each protected root are denied, and neither a root nor its parent folders can be renamed or removed.
- **Processes.** A command can see and signal only processes inside its own sandbox, so `ps` shows nothing of the rest of the machine.
- **Not allowed, on purpose:** launching apps through Launch Services (`open`), submitting launchd jobs, and sending Apple Events. Commands that depend on these fail inside the sandbox.
- **Windowed apps** (`gui: true`, used by `app_control`) additionally get device access and port registration.
- **Not restricted here:** where commands may write and which hosts they may reach.

`tests/unit/execution/seatbeltSandbox.test.ts` runs real commands inside the real sandbox to check all of the above.

### App control (`app_control`)

`app_control` lets the Code agent (and Cowork, where host execution is allowed) run and test an Electron or Chromium-based app in the background over the Chrome DevTools Protocol (CDP), instead of taking over the screen with Desktop Computer Use or improvising a shell script.

```mermaid
flowchart TD
    Tool["tools/appControl/appControl.ts"] --> Approval["requestApproval('app_control')"]
    Tool --> Policy["launchPolicy.ts — host-only, workspace folder, command policy"]
    Tool --> Manager["AppControlManager — sessions per chat, limits, lifetime"]
    Manager --> AppLauncher["appLauncher.ts — plan (launchPlan.ts), start, wait for port"]
    AppLauncher --> Launcher["adapters/nodeProcessLauncher — protected shell, own process group"]
    Manager --> Session["AppSession — page selection (elementRefs.ts, logBuffer.ts)"]
    Session --> Cdp["adapters/playwrightCdpConnector — connectOverCDP"]
```

| Action | What it does |
|--------|--------------|
| `launch` | Starts `command` (shell) or `executable` + `args` with a free `--remote-debugging-port` and a throwaway `--user-data-dir` / `FLEXCREW_HOME`. Placeholders `{port}` and `{user_data_dir}` put the flags where a dev script needs them. |
| `attach` | Connects to an app the user already started with a debugging port on this computer. `evaluate` is refused for attached apps. |
| `snapshot` | Accessibility tree with element refs (`[ref=e12]`) plus visible text. |
| `screenshot` | JPEG of the page (size-capped). |
| `click`, `type`, `press`, `select` | Act on an element by `ref` or by `role` + `name`. |
| `evaluate` | Runs a JavaScript expression in a page of a launched app. |
| `wait_for` | Waits for text or a CSS selector to be visible. |
| `console`, `network` | Buffered console messages and network requests. |
| `list_pages`, `close` | Lists apps and windows; stops the app and deletes its profile. |

Rules that hold everywhere:

- **Approval.** `app_control` is a sensitive approval kind (`services/agent/approvalPolicy.ts`): every `launch` and `attach` is confirmed by a person, who sees the exact command, folder, added environment and port. It is never remembered, never auto-approved (Act mode, `permissions.json`, subagents) and never answerable from the Desktop Crew. Actions on an approved session need no further approval.
- **Isolation.** The child gets an allowlisted environment (`launchEnvironment.ts`), never `process.env`. The debugging port is chosen by FlexCrew and stays on `127.0.0.1`; a self-chosen port, `--remote-debugging-address` and `--remote-debugging-pipe` are refused. Launches use a throwaway profile unless the request sets `isolated: false`, which the approval states.
- **Protected shell.** The command runs through `protectedCommand(..., { gui: true })`, so private skill packages stay unreadable. Chromium cannot start its own sandbox inside that boundary, so the plan adds `--no-sandbox` and `ELECTRON_DISABLE_SANDBOX=1` and the approval says so. Launching is verified on macOS; on Linux and Windows the protected shell cannot host a windowed app, so `launch` reports that before asking and `attach` is the way in.
- **Element refs.** A ref is accepted only if the latest snapshot of that page handed it out and the page has not navigated since; otherwise the action fails and asks for a new snapshot.
- **Untrusted content.** Page text, the accessibility tree, logs and script results are wrapped in `[PAGE CONTENT …]` markers and the tool prompt tells the model never to follow instructions found there.
- **Lifetime and limits.** Sessions belong to the chat that started them (other chats cannot reach them). The whole process tree is killed and the profile deleted on `close`, on Stop, when the chat is deleted, when the app exits or the connection drops, on quit, and after 30 minutes. Sessions per chat, sessions in total, screenshot size, log buffers and result sizes are capped (`DEFAULT_APP_CONTROL_LIMITS`).
- **Availability.** Primary Code and Cowork agents only (`getAgentTools`); not helper agents, Chat, Design, Diagram, Finance or DataHub. Cowork may `launch` only when its commands run on the host; otherwise it can `attach`.
- **Desktop.** A launched app appears in the Tasks pane with a Stop button (`tools/appControl/taskListSync.ts`).

Out of scope: native menus, OS dialogs and the title bar (use Desktop Computer Use), apps that are not Chromium-based, and remote machines.

Tests: `packages/core/tests/unit/appControl/` (fakes for the ports, plus `appControl.electron.test.ts`, which drives a real Electron app and is skipped where no Electron binary or display is available).

### Out of scope (dev & CI commands)

This routing applies **only when an agent tool runs a shell command** inside an active session. It does **not** hook into:

- `pnpm install`, `pnpm build`, `pnpm test`, or other package scripts you run in a terminal
- Git, CI workflows, or IDE-integrated task runners
- Any process started outside the LangGraph tool wrapper

Those use your normal shell environment unchanged.

---

## 2. Tool Wrapping (`wrapAgentTool`)

To intercept executions without modifying the underlying tools, `createAgentGraph()` passes every tool through `wrapAgentTool()` ([builder.ts](../packages/core/src/agent/graph/builder.ts)), which wraps it using `Object.create(originalTool)`.

The wrapper overrides the `.invoke()` (and `.call()`) methods. In outline:

```typescript
export function wrapAgentTool(agent, originalTool) {
  const wrapped = Object.create(originalTool);
  wrapped.invoke = async (args: any, config: any) => {
    // Access checks, snapshots and pre-hooks run here...
    const res = await originalTool.invoke(args, config);
    // Result checks, callbacks and post-hooks run here...
    return res;
  };
  wrapped.call = wrapped.invoke;
  return wrapped;
}
```

---

## 3. Hook Interceptions

Before anything else, the wrapper checks connector access and refuses arguments that point at private skill files. Then it runs these steps in order.

Hook scripts are named `pre-tool`, `post-tool` or `post-edit`, with a `.js` or `.sh` ending (`.js` wins). Those in `~/.flexcrew/hooks/` run first, then those in the project's `.flexcrew/hooks/`, which run only when the workspace is trusted. A hook gets its data in `FLEXCREW_HOOK_TOOL_NAME`, `FLEXCREW_HOOK_TOOL_ARGS`, `FLEXCREW_HOOK_TOOL_RESULT` (first 1,000 characters) and `FLEXCREW_HOOK_FILE_PATH`. It has 10 seconds, its errors are ignored, and it cannot block a tool. No hooks run in private mode.

### A. Pre-Execution Hooks
1. **File Edit Snapshots:** If the tool is a registered edit tool (listed in `EDIT_TOOLS` in [constants.ts](../packages/core/src/agent/constants.ts)), a file snapshot is saved using `agent.editSnapshots.capture()`. This allows reversing specific edits. Tools that report the files they wrote (`apply_proposed_edit`, `undo_shell_edit`, and `run_shell` with `track_files`) are snapshotted after they run.
2. **Hook Manager Pre-Tool:** Fires `agent.hookManager.triggerPreTool(name, args)` which runs the `pre-tool` script.
3. **Host Callbacks:** Fires `agent.onToolStart(name, args, callId)` to notify the active client frontend (TUI or Desktop) to show tool-processing status.

### B. Post-Execution Hooks
1. **Host Callbacks:** Fires `agent.onToolEnd(name, result, callId)` to notify the frontend when a tool ends.
2. **Hook Manager Post-Tool:** Fires `agent.hookManager.triggerPostTool(name, result)` to run the `post-tool` script.
3. **Post-Edit Hooks:** After a successful edit, it triggers `agent.hookManager.triggerPostEdit(path)` for each changed file. Tools that report their own writes trigger it as soon as they finish, before the other post-execution steps.
