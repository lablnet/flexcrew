# Desktop Modes & UI Architecture

The FlexCrew desktop app (built on Electron, React, and Tailwind CSS) provides a multi-mode workspace tailored for development, coworking, visual design, and background automation.

## Primary Desktop Tabs & Modes

The sidebar tab switcher and workspace navigation provide four primary desktop modes (plus dedicated **Diagram**, **DataHub**, and **Finance** workspaces; see [Finance](finance.md) for the Finance workflow, including the Portfolio tab and Settings → Market data):

### 1. Chat Tab (`chat`)
- **Primary Agent:** `ChatAgent`
- **Shell Execution:** None (lightweight conversational assistant)
- **Tool Capabilities:** Web search/fetch, conversation Q&A, and read-only general assistance
- **Primary Purpose:** Quick questions, brainstorming, and general conversation without modifying workspace files

### 2. Cowork Tab (`cowork`)
- **Primary Agent:** `CoworkAgent`
- **Shell Execution:** VM / Docker container isolation
- **Tool Capabilities:** `organize_folder`, `export_deliverable`, deliverable generation, and `delegate_to_coding`
- **VM Status:** Live virtualization status indicator in header (`ready` / `unavailable`)
- **Primary Purpose:** Document generation, research synthesis, file organization, and project deliverables

### 3. Code Tab (`build`)
- **Primary Agent:** `CodingAgent`
- **Shell Execution:** Host environment (guarded with approval policies)
- **Tool Capabilities:** Filesystem, ripgrep text search, git operations, testing, linting, diff patches, and `delegate_to_cowork`
- **Primary Purpose:** Software engineering, debugging, code refactoring, and test execution

### 4. Design Tab (`design`)
- **Primary Agent:** `DesignAgent`
- **Shell Execution:** None (canvas & asset workspace)
- **Tool Capabilities:** `update_design_canvas`, `read_design_canvas`, `validate_design`, `export_design`, `place_reference_image`
- **Primary Purpose:** Interactive visual design canvas with layers, inspector, and SVG/Figma/XD interchange export

---

## Desktop UI Views & Navigation

The desktop application shell integrates dedicated functional views:

| View / Tab | Component | Description |
|------------|-----------|-------------|
| **Chat / Agent** | [`AgentChatPage`](../apps/desktop/src/renderer/src/pages/AgentChatPage.tsx) | Primary conversational interface with streaming markdown, diff blocks, tool activity, and subagent panels |
| **Code Workspace** | [`BuildSidebar`](../apps/desktop/src/renderer/src/components/code/BuildSidebar.tsx) | Code file context explorer, project todos tracker, and workspace picker |
| **Cowork Workspace** | [`RightSidebar`](../apps/desktop/src/renderer/src/components/cowork/RightSidebar.tsx) | Cowork deliverables tray, connected folders manager, and schedule shortcuts |
| **Design Canvas** | [`DesignPage`](../apps/desktop/src/renderer/src/pages/DesignPage.tsx) | Interactive visual design canvas with layers panel, inspector, and Figma/XD/SVG export |
| **Diagram Studio** | [`DiagramPage`](../apps/desktop/src/renderer/src/pages/DiagramPage.tsx) | Codebase-aware Mermaid diagram studio with multi-page workbooks, Monaco editor, sketch mode, history, and SVG/PNG/PDF/MMD exports |
| **Cowork Projects** | [`ProjectsPage`](../apps/desktop/src/renderer/src/pages/ProjectsPage.tsx) | Dedicated dashboard to create, switch, and manage isolated Cowork project workspaces |
| **Schedules** | [`SchedulePage`](../apps/desktop/src/renderer/src/pages/SchedulePage.tsx) & [`ScheduleDetailPage`](../apps/desktop/src/renderer/src/pages/ScheduleDetailPage.tsx) | Cron and recurring background schedule configuration, run history, and live output inspection |
| **Side Chat Panel** | [`SideChatPanel`](../apps/desktop/src/renderer/src/components/sideChat/SideChatPanel.tsx) | Multi-tab scratchpad and conversational branch for quick questions without polluting the main history |

---

## Workspace & Folder Scopes

| UI Control | Target Scope | Shell CWD | Agent File Scope |
|------------|--------------|-----------|------------------|
| **Sidebar Footer** (folder name) | **Project Root** — workspace anchor, SQLite session store `~/.flexcrew/projects/<slug>/flexcrew.db` | Yes | Primary tree |
| **Header “+ connect folder”** | **Connected Folders** — additional absolute folder paths for multi-repo or asset access | No (stays on project root) | Read/write via absolute paths; injected into system prompt |
| **Cowork / Code Workspace Pickers** | **Mode-specific root folder** | Yes | Scoped to active mode workspace |

---

## Key UI Components & Modals

| Component | File | Purpose |
|-----------|------|---------|
| `ChatHeader` | `ChatHeader.tsx` | Active mode header, model picker, context token progress, connected folder manager |
| `ChatView` | `ChatView.tsx` | Virtualized/scrollable message stream, streaming tokens, live tool badges, diff views |
| `TurnStatusLine` | `@flexcrew/ui` `TurnStatusLine.tsx` | Running turn time under the transcript ("Working... · 1m 05s"), then "Took 1m 05s" until the next turn. See "Turn timer" below |
| `InputBar` | `InputBar.tsx` | Multiline prompt input, file attachment picker, slash command autocomplete (`/`) |
| `ApprovalModal` | `ApprovalModal.tsx` | Permission confirmation prompt (*Once*, *Always*, *Deny*) for shell and file modifications |
| `QAModal` | `QAModal.tsx` | Clarification modal for agent multi-choice questions and user input |
| `SubagentPanel` | `SubagentPanel.tsx` | Real-time status cards for spawned specialist subagents |
| `SideChatPanel` | `SideChatPanel.tsx` | Multi-tab parallel branch panel available across Cowork, Code, Design, Diagram, DataHub, and Finance |
| `SideChatLauncher` | `SideChatLauncher.tsx` | Consistent launcher in workspace headers with live activity pulse indicator |
| `DesignCanvas` | `DesignCanvas.tsx` | Vector canvas renderer supporting agent patches, layer tree, and artboards |
| `DiagramStudio` | `DiagramStudio.tsx` | Mermaid workbench with Canvas/Split/Code views, Monaco editor, pan/zoom canvas, Rough.js sketch styling, 50-snapshot history, and full-bounds exports |

---

## Turn timer

Every chat transcript (desktop chats in all modes, Side Chat tabs and the web app) shows how long the agent has been working on the current turn, like Claude Code does. The line under the transcript reads "Working... · 12s" while the turn runs, and the time keeps counting while the reply streams in. When the turn ends it changes to a quiet "Took 1m 05s" that stays until the next turn. Turns under a second show nothing afterwards.

- Rules live in `packages/ui/src/chat/lib/turnTimer.ts` (`formatElapsed`, `nextClock`, `turnTimerText`). The React binding is `useTurnTimer(processing, key)` and the markup is `TurnStatusLine`. `ChatTranscript` wires them up, so hosts only pass a `timerKey`.
- Each chat has its own clock, kept outside React, so switching chats or remounting the transcript never restarts a running turn. Desktop keys it by session name (the open chat and chats shown beside it share the `chat:<name>` key, so moving a chat keeps its clock), Side Chat by tab id, and web by chat id. A new web chat moves its clock to the real id with `rekeyTurnTimer` when the chat is created. A chat in its own window has its own renderer and so its own clocks.
- A turn that finished while its chat was off screen gets no "Took" line, because its exact end was not seen (`leaveClock`). A window or tab in the background keeps exact times. Durations are kept in memory only and are not saved with the chat.
- Only the status line re-renders each second (`TurnStatus`), not the transcript. The seconds are hidden from screen readers, which hear the status text and the final "Took" line instead.

## IPC Communication Architecture

The Desktop UI communicates with the Node.js agent host via typed Electron IPC bridges (`apps/desktop/src/preload/index.ts`):

- **Mode Switching:** `agent:set-mode` (`build` | `cowork` | `chat` | `design` | `diagram` | `datahub` | `finance`)
- **Messaging:** `agent:send-message`, `agent:interrupt`
- **Side Chat:** `side-chat:send`, `side-chat:stop`, `side-chat:discard`, `side-chat:update`
- **Streaming & Events:** `agent:stream-token`, `agent:tool-start`, `agent:tool-end`, `agent:state`
- **Permissions & QA:** `agent:approval-needed`, `agent:approve`, `agent:qa-needed`, `agent:qa-submit`
- **Design Canvas:** `design:get-document`, `design:patch-canvas`, `design:export`
- **Diagram Studio:** `diagram:get-document`, `diagram:patch-document`, `diagram:restore-history`, `diagram:export`, `diagram:copy-png`
- **Cowork Projects & Schedules:** `agent:select-cowork-project`, `agent:create-cowork-project`, `agent:save-schedule`, `agent:run-schedule`