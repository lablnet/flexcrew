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
| `InputBar` | `InputBar.tsx` | Multiline prompt input, file attachment picker, slash command autocomplete (`/`) |
| `ApprovalModal` | `ApprovalModal.tsx` | Permission confirmation prompt (*Once*, *Always*, *Deny*) for shell and file modifications |
| `QAModal` | `QAModal.tsx` | Clarification modal for agent multi-choice questions and user input |
| `SubagentPanel` | `SubagentPanel.tsx` | Real-time status cards for spawned specialist subagents |
| `SideChatPanel` | `SideChatPanel.tsx` | Multi-tab parallel branch panel available across Cowork, Code, Design, Diagram, DataHub, and Finance |
| `SideChatLauncher` | `SideChatLauncher.tsx` | Consistent launcher in workspace headers with live activity pulse indicator |
| `DesignCanvas` | `DesignCanvas.tsx` | Vector canvas renderer supporting agent patches, layer tree, and artboards |
| `DiagramStudio` | `DiagramStudio.tsx` | Mermaid workbench with Canvas/Split/Code views, Monaco editor, pan/zoom canvas, Rough.js sketch styling, 50-snapshot history, and full-bounds exports |

---

## Layout: text that fits

Text must fit where it is drawn, in every panel and at every window size the app allows (900×600 and up).

- **The chat column keeps a readable width.** It never gets narrower than 360px (`CHAT_MIN_WIDTH` in
  `lib/layout/sidePanels.ts`, shared by the chat, the dock and the right sidebar). `sidePanelLayout` decides from
  the window's width what fits beside it. First the right sidebar (Progress, session context) shrinks to 240px and
  then closes, since its Plan and Tasks can be docked. Then the chat list closes, and its rail toggle brings it back
  once there is room (or closes Side Chat to make room). Last, when Side Chat and the dock still do not both fit,
  the dock steps aside while Side Chat is open and comes back when it closes. The dock and Side Chat are what you
  opened, so they win. Each panel's minimum is part of the row's own minimum width, so the dock shrinks before
  anything is painted under it.
- **Headers answer to their own width.** The chat header (`.chat-header`, below 760px) and the header of every
  docked or popped-out pane (`.pane-header`, below 520px) are CSS size containers in `index.css`. When narrow,
  their buttons drop their labels (`.chat-header-wide`, `.pane-header-label`) and keep their icons, tooltips and
  aria-labels. Window-width breakpoints are not enough, because a docked pane makes the chat narrow in a wide
  window. Rows of controls (the composer's folder, branch and mode, pane headers) wrap rather than run off the
  edge, and the file editor keeps at least 160px of height whatever its header does.
- **How it is checked.** `apps/desktop/scripts/lib/textFitProbe.mjs` finds text that spills past its box, is cut
  off by any box that clips it without an ellipsis, runs off the window, or sits under another panel. Scrolling
  areas (per axis), deliberate truncation, editors, terminals, hidden, inert and screen-reader-only text, closed
  `<details>`, and popovers, menus and dialogs are skipped. The `text-fit` group of `test-code-workspace.mjs`
  plants two problems to prove the probe sees them. It then probes Code, Cowork and Chat, the right sidebar, Side
  Chat, the dock, Side Chat with the dock, and every Settings section at 900×600, 1280×820 and 1440×900, and fails
  on any finding. With `FLEXCREW_TEST_TEXT_FIT=<file>` every screen any group takes a picture of is probed too, and
  the findings are written to that file. `FLEXCREW_TEST_TEXT_FIT_REPORT_ONLY=1` lists the `text-fit` group's
  findings instead of failing, for a first look after changing a panel.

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