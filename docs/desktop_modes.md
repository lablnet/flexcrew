# Desktop Modes & UI Architecture

The FlexCrew desktop app (built on Electron, React, and Tailwind CSS) provides a multi-mode workspace tailored for development, coworking, visual design, and background automation.

## Desktop Modes

The app has seven modes. **Chat**, **Cowork** and **Code** are in the mode menu at the top of the chat list. **Design**, **Diagram**, **DataHub** and **Finance** each have their own page, opened from the icon rail at the left edge of the window.

### 1. Chat (`chat`)
- **Primary Agent:** `ChatAgent`
- **Shell Execution:** None (lightweight conversational assistant)
- **Tool Capabilities:** Web search/fetch, conversation Q&A, and read-only general assistance
- **Primary Purpose:** Quick questions, brainstorming, and general conversation without modifying workspace files

### 2. Cowork (`cowork`)
- **Primary Agent:** `CoworkAgent`
- **Shell Execution:** Isolated, in the environment chosen in Settings → Virtual machines (native VM, Docker or Lima)
- **Tool Capabilities:** `organize_folder`, `export_deliverable`, deliverable generation, and `delegate_to_coding`
- **VM Status:** "VM offline" shows in the header only where it matters. Cowork shows it as soon as the VM is not ready, because its commands and skill scripts run there. Other modes show it only after a skill script in that chat was refused for lack of a VM. Hover text says what does not work, and a click opens Settings → Virtual machines.
- **Primary Purpose:** Document generation, research synthesis, file organization, and project deliverables

### 3. Code (`build`)
- **Primary Agent:** `CodingAgent`
- **Shell Execution:** Host environment (guarded with approval policies), or the other machine for a chat that works on one (see [Remote machines](remote-sessions.md))
- **Tool Capabilities:** Filesystem, ripgrep text search, git operations, testing, linting, diff patches, and `delegate_to_cowork`
- **Primary Purpose:** Software engineering, debugging, code refactoring, and test execution

### 4. Design (`design`)
- **Primary Agent:** `DesignAgent`
- **Shell Execution:** None (canvas & asset workspace)
- **Tool Capabilities:** `update_design_canvas`, `read_design_canvas`, `validate_design`, `find_design_overlaps`, `export_design`, `place_reference_image`
- **Primary Purpose:** Interactive visual design canvas with layers, inspector, and Figma, XD, SVG and interactive HTML export

### 5. Diagram (`diagram`)
- **Primary Agent:** `DiagramAgent`
- **Shell Execution:** None (diagram workbook)
- **Tool Capabilities:** Diagram tools plus read-only code search
- **Primary Purpose:** Mermaid diagrams drawn from your code. See [Diagram Studio](diagrams.md)

### 6. DataHub (`datahub`)
- **Primary Agent:** `DatahubAgent`
- **Shell Execution:** None
- **Tool Capabilities:** DataHub browser, template and dataset tools, web search and URL reading
- **Primary Purpose:** Collecting structured data from websites. See [DataHub](datahub.md)

### 7. Finance (`finance`)
- **Primary Agent:** `FinanceAgent`
- **Shell Execution:** None
- **Tool Capabilities:** `finance_analyze`, `finance_propose_edit`, `finance_market`
- **Primary Purpose:** Cash analysis, budgets, scenarios and a portfolio. See [Finance](finance.md)

---

## Desktop UI Views & Navigation

The desktop application shell integrates dedicated functional views:

| View / Tab | Component | Description |
|------------|-----------|-------------|
| **Chat / Agent** | [`AgentChatPage`](../apps/desktop/src/renderer/src/pages/AgentChatPage.tsx) | Primary conversational interface with streaming markdown, diff blocks, tool activity, and specialist cards |
| **Code Workspace** | [`WorkspaceDock`](../apps/desktop/src/renderer/src/components/dock/WorkspaceDock.tsx) | The panel beside the chat: files, plan, changes, terminal, tests and more, as tabs |
| **Cowork Workspace** | [`WorkspaceDock`](../apps/desktop/src/renderer/src/components/dock/WorkspaceDock.tsx) | The same panel, with deliverables and schedules |
| **Design Canvas** | [`DesignPage`](../apps/desktop/src/renderer/src/pages/DesignPage.tsx) | Interactive visual design canvas with layers panel, inspector, and Figma/XD/SVG/HTML export |
| **Diagram Studio** | [`DiagramPage`](../apps/desktop/src/renderer/src/pages/DiagramPage.tsx) | Codebase-aware Mermaid diagram studio with multi-page workbooks, Monaco editor, sketch mode, history, and SVG/PNG/PDF/MMD exports |
| **DataHub** | [`DataHubPage`](../apps/desktop/src/renderer/src/pages/DataHubPage.tsx) | Browser, extraction templates and collected datasets |
| **Finance** | [`FinancePage`](../apps/desktop/src/renderer/src/pages/FinancePage.tsx) | Cash, budget and portfolio workspace |
| **Cowork Projects** | [`ProjectsPage`](../apps/desktop/src/renderer/src/pages/ProjectsPage.tsx) | Dedicated dashboard to create, switch, and manage isolated Cowork project workspaces |
| **Schedules** | [`SchedulePage`](../apps/desktop/src/renderer/src/pages/SchedulePage.tsx) & [`ScheduleDetailPage`](../apps/desktop/src/renderer/src/pages/ScheduleDetailPage.tsx) | Cron and recurring background schedule configuration, run history, and live output inspection |
| **Side Chat Panel** | [`SideChatPanel`](../apps/desktop/src/renderer/src/components/sideChat/SideChatPanel.tsx) | Multi-tab scratchpad and conversational branch for quick questions without polluting the main history. A tab of the panel beside the chat in Code and Cowork, a column of its own in the other modes. Chat has no Side Chat |

---

## Workspace & Folder Scopes

| UI Control | Target Scope | Shell CWD | Agent File Scope |
|------------|--------------|-----------|------------------|
| **Folder button in the composer** (Cowork, Code, Design, Diagram) | **Workspace folder** of that mode | Yes, in Cowork and Code (the other two have no shell) | Primary tree |
| **Add workspace folders** (Cowork, in the composer's **+** menu) | **Connected folders**: more folders beside the primary one. The star on a folder in the **Files** pane makes it the primary one | No (stays on the primary folder) | Read/write via absolute paths |
| **Settings → Permissions & workspace** | **Default connected folders** (used when a workspace opens without its own folder selection) and **Additional allowed directories** | No | Applies to newly opened chats |

Desktop chats are not stored in the workspace folder. They share one SQLite database under `~/.flexcrew/projects/<slug>/flexcrew.db`, whose slug stands for the app's own data folder (`~/.flexcrew/desktop/app`).

---

## Key UI Components & Modals

| Component | File | Purpose |
|-----------|------|---------|
| `ChatHeader` | `ChatHeader.tsx` | Chat title (click to rename), incognito, VM status, context usage ring, and the button that opens the panel beside the chat. In modes without that panel, the Side Chat and Deliverables buttons are here where they apply |
| `ChatView` | `ChatView.tsx` | Virtualized/scrollable message stream, streaming tokens, live tool badges, diff views |
| `TurnStatusLine` | `@flexcrew/ui` `TurnStatusLine.tsx` | Running turn time under the transcript ("Working... · 1m 05s"), then "Took 1m 05s" until the next turn. See "Turn timer" below |
| `InputBar` | `InputBar.tsx` | Multiline prompt input, file attachment picker, slash command autocomplete (`/`), workspace folder, approval mode and model picker |
| `InlineApprovalCard` | `InlineApprovalCard.tsx` | Permission request (*Allow once*, *Always allow*, *Deny*) drawn at the end of the conversation that asked. See "Approvals and questions in the chat" below |
| `InlineQuestionCard` | `InlineQuestionCard.tsx` | The agent's multiple-choice questions (and plan review), one at a time, at the end of the conversation |
| `ApprovalModal` / `QAModal` | `ApprovalModal.tsx`, `QAModal.tsx` | Dialog fallback, used only when the conversation that asked is not on screen |
| `SubagentToolCard` | `SubagentToolCard.tsx` | Live card in the conversation for each specialist (subagent); a click opens it in the Specialists pane |
| `SideChatPanel` | `SideChatPanel.tsx` | Multi-tab parallel branch panel available across Cowork, Code, Design, Diagram, DataHub, and Finance |
| `SideChatLauncher` | `SideChatLauncher.tsx` | Consistent launcher in workspace headers with live activity pulse indicator |
| `DesignCanvas` | `DesignCanvas.tsx` | Vector canvas renderer supporting agent patches, layer tree, and artboards |
| `DiagramStudio` | `DiagramStudio.tsx` | Mermaid workbench with Canvas/Split/Code views, Monaco editor, pan/zoom canvas, hand-drawn sketch look, up to 30 revisions per page, and full-bounds exports |

---

## Turn timer

Every chat transcript (desktop chats in all modes, Side Chat tabs and the web app) shows how long the agent has been working on the current turn, like Claude Code does. The line under the transcript reads "Working... · 12s" while the turn runs, and the time keeps counting while the reply streams in. When the turn ends it changes to a quiet "Took 1m 05s" that stays until the next turn. Turns under a second show nothing afterwards.

- Rules live in `packages/ui/src/chat/lib/turnTimer.ts` (`formatElapsed`, `nextClock`, `turnTimerText`). The React binding is `useTurnTimer(processing, key)` and the markup is `TurnStatusLine`. `ChatTranscript` wires them up, so hosts only pass a `timerKey`.
- Each chat has its own clock, kept outside React, so switching chats or remounting the transcript never restarts a running turn. Desktop keys it by session name (the open chat and chats shown beside it share the `chat:<name>` key, so moving a chat keeps its clock), Side Chat by tab id, and web by chat id. A new web chat moves its clock to the real id with `rekeyTurnTimer` when the chat is created. A chat in its own window has its own renderer and so its own clocks.
- A turn that finished while its chat was off screen gets no "Took" line, because its exact end was not seen (`leaveClock`). A window or tab in the background keeps exact times. Durations are kept in memory only and are not saved with the chat.
- Only the status line re-renders each second (`TurnStatus`), not the transcript. The seconds are hidden from screen readers, which hear the status text and the final "Took" line instead.

## Research

Research makes a chat answer like a careful researcher, the way Claude's Research toggle does. It works in Chat, Code and Cowork chats.

- Turn it on from the composer's **+** menu (**Research**). A **Research** chip appears beside the +; its cross turns it off. It belongs to the chat: it stays on for that chat until you turn it off, a new chat starts without it, and it is forgotten when the app quits.
- While it is on, every turn of that chat is answered as a research task. The agent asks one clarifying question if the request is too vague, starts with a short plan, searches the web broadly and then narrowly, reads the best pages in full, checks important claims against a second source, and writes a report: a direct answer first, sections, a table when comparing, what is uncertain, numbered citations and a **Sources** list. It cites only pages it found or opened in that turn.
- In Code and Cowork the agent sends `research` specialists for independent parts at the same time (two to four is usual). Chat has no specialists and works through the parts itself.
- Nothing else changes: the same tools, approvals and spending limits apply, and the instructions are sent for each turn only, never saved into the conversation. A research turn can take a few minutes and uses more of your model's quota.
- With an installed CLI agent (Claude Code, Codex and others) the instructions are sent with the turn as well (they are part of the per-turn context), but the CLI writes in its own style; Claude Code, for example, ends with a Sources list without numbered markers.

Rules: core `services/research/researchMode.ts` (`canResearch`, `researchNoteFor`: only the chat's own agent, only with `web_search`) and the text in `prompts/research/researchMode.ts`, added to the turn's context in `invoke.ts`. `AgentConfig.research` is set by the host (`setResearch` and `researchChats` in `main/agentHost.ts`, IPC `agent:set-research` for the open chat only). The window side is `lib/research.ts`, `useResearchMode`, `ResearchContext`, the item in `AddAttachmentMenu` and `ResearchChip`. Real-app group: `research`.

## Fork, Ask in side chat and Rewind on a reply

The toolbar under a reply in the main chat (every mode) offers, besides Copy, Read aloud and Retry:
- **Fork.** A new chat starts with this chat's conversation up to that reply, in the same mode and folder, and is listed under the chat it came from with the title "… (fork)". The original chat is not changed. Host rules are in `main/sessions/chatFork.ts` (`conversationUpTo`, `createChatForker`; IPC `chat:fork`, open chat only, refused while it works, for chats on another machine and for incognito chats, whose copy would be saved). A Code chat's Timeline still has "Fork from here", which adds a worktree with the files as they were.
- **Ask in side chat.** Opens Side Chat with the reply quoted in its box (`quoteForSideChat`, the `ask-in-side-chat` app command). Nothing is sent until you send it. Plain Chat has no Side Chat to open.
- **Rewind.** On an earlier reply, it opens your next message for editing. Sending it continues the chat from that reply, and what came after is kept as another version ("‹ 1 / 2 ›"), as with any edit. The reply that ends the chat has no Rewind. Which message follows each reply is `userMessageAfterReplies` in `packages/ui/src/chat/lib/messageEditing.ts`.

The buttons are added only around the main chat's transcript (`WithReplyActions` in `ChatView`), because they act on the open chat. Side Chat and chats beside the open one keep their own buttons.

## Tool steps folded into one line

Two or more tool steps in a row (with no text between them) show as one line, for example "Read 6 files, searched 3 times, ran 1 command", with an arrow that opens the full list. While the turn works, the line shows a spinner and the step running now. A step that failed makes the line say "1 failed" and opens it. A lone step, a step with attachments (a screenshot), and a step the host draws as a card (specialists, review findings, test results, nested chats) stay on their own. The rules are pure in `packages/ui/src/chat/lib/toolRuns.ts` (`foldToolRuns`, `toolRunSummary`), and failure detection is one shared function (`lib/toolOutput.ts`). The markup is `ToolRunGroup` with `useToolRunGroup`. `ChatTranscript` applies it, so every desktop mode, Side Chat, chats beside the open one, chat windows and the web app get it.

## Approvals and questions in the chat

Approvals and the agent's questions show inside the conversation that asked, like a message, the way Claude does it. The card sits under the last message with the same choices the dialog had. It scrolls into view and takes keyboard focus, unless you are typing a message. Escape answers Deny or Cancel, as closing the dialog did.

- Placement rules live in `lib/pendingPrompts.ts` (`promptPlacement`). A prompt shows inline when its conversation is on screen. It falls back to the old dialog when Settings or any dialog covers the app, when a full-screen layer is open (Design and Diagram full screen, the prototype player, all marked `data-covers-app`), when the open page has no chat, or when a Side Chat prompt arrives while Side Chat is closed or another tab is in front. `useAppCovered` watches the page for open dialogs (`COVERING_SELECTOR`, popovers excluded), so a new dialog needs no extra wiring. A prompt shown as a dialog stays one until it is answered. During a full-screen call the call view shows approvals itself, and questions use the dialog.
- `usePendingPrompts` (App) decides the placement and feeds `InlinePromptsContext`. Each conversation view mounts `InlinePrompts`, which registers itself through `useInlinePrompts`, as the `ChatTranscript` `footer`. The main chat uses surface `chat`, and Side Chat uses `side-chat`. Finance's page stays mounted while hidden, so its chat registers only while Finance is the open page (`ChatView` `showPrompts`).
- Prompts raised by a Side Chat turn carry `sideChat: true` and the tab's `sideChatId` from the host (`agentHost/turns.ts`, kept on replay), so they appear under that Side Chat tab and never in the main chat.
- How far you got through a set of questions is kept in `usePendingPrompts` by question set, so moving between card and dialog keeps your answers. A card takes keyboard focus only when nothing has focus or focus is in its own conversation (`data-prompt-surface`, `shouldTakeFocus`).
- The question steps (`lib/questionFlow.ts`, `useQuestionFlow`) are shared by the card and the dialog. A chat shown beside the open one keeps its own approval strip (`LiveChat`), and a chat that is not open still waits in the inbox.

## Layout: text that fits

Text must fit where it is drawn, in every panel and at every window size the app allows (900×600 and up).

- **The icon rail shrinks in a short window.** Its buttons and the space between them get smaller together
  (`RailButton`), so Settings at the bottom stays in view at the smallest window and when the app is zoomed in.
- **The default text size follows the room there is.** Everything is sized in `rem`, so the root size sets how dense
  the app is. With Interface size on Default it is 16px at 900×600 and above, and goes down to 14px as the page gets
  fewer CSS pixels, which happens when the app is zoomed in (⌘+). It changes gradually, so zooming in still makes
  things larger, and ⌘0 returns to 100%. A size the user picked is never changed, and windows that are small by
  design (a chat in its own window, a popped-out pane) keep the normal size (`lib/displayPrefs.ts`).
- **Pages of two panes give up the chat list first.** Design, Diagram and DataHub need 660px (`SPLIT_PAGE_MIN_WIDTH`).
  Without that, the list closes and its rail toggle opens it over the page (`useChatListDrawer`); choosing a chat,
  a click on the page or Escape closes it again.
- **The composer answers to its own width.** Its controls take one or two rows (`.composer` in `index.css`); in a
  narrow one the model gets its own line, so its name stays readable and Send stays beside the other buttons. A
  very narrow Design chat can still need a third.
- **Centred start screens use `m-auto`, not `items-center`.** When such a block is taller than its pane, `items-center`
  pushes its top out of reach.
- **The chat column keeps a readable width.** It never gets narrower than 360px (`CHAT_MIN_WIDTH` in
  `lib/layout/sidePanels.ts`), and the panel beside it (the dock) never narrower than 300px (`DOCK_MIN_WIDTH`).
  `sidePanelLayout` decides from the window's width what fits: the chat list closes first, and its rail toggle then
  opens it over the page. Side Chat does not compete with the dock, because in Code and Cowork it is a tab of it.
  A dock whose chat is behind another page (Schedule, Projects) is hidden and never unmounted (`WorkspaceDock`
  `hidden`), so its panes keep what they hold, such as a docked file's unsaved text.
- **Headers answer to their own width.** The chat header (`.chat-header`, below 760px) and the header of every
  docked or popped-out pane (`.pane-header`, below 520px) are CSS size containers in `index.css`. When narrow,
  their buttons drop their labels (`.chat-header-wide`, `.pane-header-label`) and keep their icons, tooltips and
  aria-labels. Window-width breakpoints are not enough, because a docked pane makes the chat narrow in a wide
  window. Rows of controls (the composer's folder, branch and mode, pane headers) wrap rather than run off the
  edge, and the file editor keeps at least 160px of height whatever its header does.
- **The smallest sizes have their own check.** The `small-window` group visits every mode, page and Settings section
  at 900×600 and zoomed in to 158%, and also checks that the composer is centred and the title is not cut.
  `FLEXCREW_TEST_WINDOW=zoomed` or `smallest` runs one size, so both can run at the same time, and
  `FLEXCREW_TEST_OUT=<folder>` tests a build other than `out/`.
- **How it is checked.** `apps/desktop/scripts/lib/textFitProbe.mjs` finds text that spills past its box, is cut
  off by any box that clips it without an ellipsis, runs off the window, or sits under another panel. Scrolling
  areas (per axis), deliberate truncation, editors, terminals, hidden, inert and screen-reader-only text, closed
  `<details>`, and popovers, menus and dialogs are skipped. The `text-fit` group of `test-code-workspace.mjs`
  plants two problems to prove the probe sees them. It then probes Code, Cowork and Chat, the empty dock, Side Chat
  in the dock, the dock with Plan and Tasks (with and without Side Chat), and every Settings section at 900×600,
  1280×820 and 1440×900, and fails on any finding. With `FLEXCREW_TEST_TEXT_FIT=<file>` every screen any group takes a picture of is probed too, and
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
- **Diagram Studio:** `diagram:get-document`, `diagram:patch-document`, `diagram:restore-revision`, `diagram:export`, `diagram:copy-png`
- **Cowork Projects & Schedules:** `agent:select-cowork-project`, `agent:create-cowork-project`, `agent:save-schedule`, `agent:run-schedule`
