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

- **The chat column keeps a readable width.** `chat-main` has a 360px floor. The right sidebar (Progress,
  session context) may shrink to 240px and the dock to 300px, so they give way before the chat does. In a compact
  window (under 1400px) Side Chat or the dock takes the place of the right sidebar (`rightSidebarFits` in
  `lib/layout/sidePanels.ts`), since its Plan and Tasks can be docked.
- **The chat header answers to its own width.** It is a CSS size container (`.chat-header` in `index.css`).
  Below 760px its buttons drop their labels (`.chat-header-wide`) and keep their icons, tooltips and aria-labels,
  so the chat title truncates instead of running under them. Window-width breakpoints are not enough here,
  because a docked pane makes the chat narrow in a wide window.
- **Rows of controls wrap.** The composer's folder, branch and mode controls, and the header of every docked pane
  (Changes, Timeline, File, Plan, Tasks, Tests, a chat beside), wrap onto a second row when narrow. Button labels
  stay on one line (`whitespace-nowrap`), and titles keep room for a few words.
- **How it is checked.** `apps/desktop/scripts/lib/textFitProbe.mjs` finds text that spills past its box, is cut
  off without an ellipsis, or runs off the window. Scrolling areas, deliberate truncation, editors, terminals,
  hidden and screen-reader-only text are skipped. The `text-fit` group of `test-code-workspace.mjs` runs it over
  Code, Cowork and Chat, Side Chat and every Settings section at 900×600 and 1280×820, and fails on any finding.
  With `FLEXCREW_TEST_TEXT_FIT=<file>` every screen any group takes a picture of is probed too, and the findings
  are written to that file. Use it after changing a panel.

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