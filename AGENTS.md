# Project Instructions for FlexCrew

This is the canonical project memory and instruction file. Keep project context and agent guidance here rather than creating a separate `AGENT.md`.

## About this project
- TypeScript coding agent using LangChain JS + LangGraph JS.
- **Monorepo**: shared core, CLI (Ink TUI), and Electron desktop (React + Tailwind).
- Terminal UI: React Ink + Yoga. Desktop UI: Electron with session sidebar.
- Goal: feel like Claude Desktop / Grok Build in terminal and desktop.
- Supports OpenAI, Anthropic, Google Gemini, and Ollama model integrations.

## Coding guidelines
- Keep code clean, OOP, TypeScript type-safe.
- Prefer composition, React functional components, and modular abstractions.
- Give modules one clear responsibility; share domain behavior through services rather than importing agent tools into host code.
- Add useful function documentation and explain non-obvious decisions in inline comments. Avoid comments that merely repeat the code.
- Always respect `.gitignore` in workspace tools.
- When editing files, prefer precise search-and-replace (`editFile`) or unified patch previews (`proposeEdit`).
- End deep imports or relative local imports with `.js` suffix to satisfy ESM NodeNext requirements.
- **Desktop/React Component Separation (Thin UI / Headless Architecture)**:
  - React pages and UI components must be purely presentational (JSX markup, UI layout, and styling).
  - Components and pages must **not** contain raw business logic, algorithmic data processing, inline mathematical/analytical transformations, or heavy TS/JS logical operations.
  - All state management, side effects, data fetching, computations, and domain workflows must be delegated to custom hooks (`hooks/`), dedicated utility functions (`utils/`), external libraries, or core services.
  - Components should only consume data and action dispatchers exposed by hooks/utilities and bind them to markup and UI events.

### Core Software Engineering & Code Quality Principles
All code written, reviewed, or modified by agents must strictly adhere to each of the following 50 principles:

1. **SOLID Principles**: Adhere to all foundational object-oriented design principles collectively to ensure clean, maintainable, and adaptable architectures.
2. **DRY (Don't Repeat Yourself)**: Eliminate duplicate logic and ensure every piece of business knowledge has a single, unambiguous representation across the codebase.
3. **KISS (Keep It Simple, Stupid)**: Favor simple, clear, and straightforward designs over clever or unnecessarily complex abstractions.
4. **YAGNI (You Aren't Gonna Need It)**: Implement only what is currently required by specifications; avoid building speculative or unused features.
5. **Separation of Concerns (SoC)**: Isolate distinct features, responsibilities, and application layers into cleanly decoupled modules and boundaries.
6. **Single Responsibility Principle (SRP)**: Each class, module, or function must have one, and only one, reason to change.
7. **Open/Closed Principle (OCP)**: Software entities should be open for extension but closed for modification.
8. **Liskov Substitution Principle (LSP)**: Subtypes must be completely substitutable for their base types without altering program correctness.
9. **Interface Segregation Principle (ISP)**: Favor small, fine-grained, client-specific interfaces over bloated, general-purpose ones.
10. **Dependency Inversion Principle (DIP)**: High-level modules must depend on abstractions/interfaces rather than concrete implementations.
11. **Dependency Injection (DI)**: Explicitly inject external dependencies and collaborators rather than instantiating them internally or relying on ambient globals.
12. **Don't Repeat Abstraction (DRA)**: Avoid redundant abstraction layers that mirror existing interfaces without providing new domain or operational value.
13. **Composition Over Inheritance**: Assemble complex behaviors through object composition rather than deep, rigid class inheritance hierarchies.
14. **Encapsulation**: Hide internal implementation details and state representations behind clear, cohesive public boundaries.
15. **Abstraction**: Expose only essential domain concepts and hide underlying infrastructural and algorithmic complexity.
16. **High Cohesion**: Keep related behaviors and responsibilities tightly focused together within the same module or class.
17. **Low Coupling**: Minimize inter-module dependencies to allow modules to be tested, modified, and replaced independently.
18. **Principle of Least Knowledge (Law of Demeter)**: Modules should only communicate with immediate collaborators and avoid traversal anti-patterns (`a.b.c()`).
19. **Principle of Least Astonishment (POLA)**: Interfaces, naming, and behaviors must be predictable, intuitive, and never surprise callers.
20. **Convention Over Configuration**: Adopt established repository and framework conventions to eliminate unnecessary configuration and boilerplate.
21. **Fail Fast Principle**: Detect and report failures immediately at the source; fail predictably when unexpected conditions arise without masking errors.
22. **Defensive Programming**: Validate inputs, sanitize boundaries, assert preconditions, and handle edge cases gracefully to safeguard execution.
23. **Clean Code Principles**: Write clear, expressive code with self-documenting naming, disciplined formatting, small functions, and clear developer intent.
24. **Clean Architecture**: Organize code into concentric layers with a strict inward dependency rule protecting core business policies from external tools.
25. **Hexagonal Architecture (Ports and Adapters)**: Decouple application core logic from transport mechanisms, external services, databases, and UI via explicit ports and adapters.
26. **Domain-Driven Design (DDD)**: Model software around core domain entities, value objects, aggregates, repositories, and ubiquitous domain language.
27. **Test-Driven Development (TDD)**: Design components for verifiable behavior, writing focused tests that validate expectations and guard against regression.
28. **Design by Contract (DbC)**: Explicitly define, document, and enforce preconditions, postconditions, and invariant guarantees for methods and classes.
29. **Command Query Separation (CQS)**: Methods that change state must not return data, and methods that return data must produce no side effects.
30. **Command Query Responsibility Segregation (CQRS)**: Separate read and write data models and operations when distinct domain requirements demand optimized paths.
31. **Immutability**: Favor immutable data structures and state transitions to prevent accidental mutation, simplify reasoning, and avoid concurrency bugs.
32. **Idempotency**: Ensure state-altering operations can be safely invoked multiple times with identical parameters without unintended side effects.
33. **Stateless Design**: Prefer stateless services and functional transformations where feasible to simplify testing, horizontal scaling, and concurrency.
34. **Modularity**: Partition system capabilities into discrete, cohesive, and loosely coupled modules with well-defined APIs.
35. **Reusability**: Construct utility logic, algorithms, and UI components so they can be reused across multiple contexts without modification.
36. **Extensibility**: Design architectures with plugin points, strategy patterns, and lifecycle hooks so new capabilities can be introduced with zero regression risk.
37. **Scalability**: Design modules and data flows to handle growing data volume, throughput, and operational demands efficiently without architectural bottlenecks.
38. **Maintainability**: Ensure code is easily readable, cleanly structured, modular, and thoroughly documented for long-term evolvability.
39. **Readability**: Prioritize code clarity over brevity or cleverness; code is read far more often than it is written.
40. **Testability**: Structure classes, functions, and modules with clear dependencies and observable outputs to facilitate effortless unit and integration testing.
41. **Robustness**: Build system components that cope gracefully with unexpected errors, invalid inputs, and varying operational environments.
42. **Fault Tolerance**: Isolate failures in subsystem boundaries so partial failures do not cascade into system-wide crashes.
43. **Graceful Degradation**: When a component or downstream dependency fails, maintain core operations with reduced capability rather than abruptly halting.
44. **Secure by Design**: Integrate security into every architectural decision from the ground up, rather than retrofitting it as an afterthought.
45. **Principle of Least Privilege (PoLP)**: Grant modules, tools, services, and users only the minimal access scopes and permissions necessary to execute their role.
46. **Defense in Depth**: Employ multiple independent layers of security and validation so the failure of one check does not compromise the system.
47. **Don't Trust User Input**: Never trust external or untrusted data; rigorously sanitize, validate, and constrain all user and foreign inputs at system entry points.
48. **Explicit Over Implicit**: Make dependencies, contracts, parameters, data transformations, and configuration choices transparent and explicit.
49. **Avoid Premature Optimization**: Prioritize correctness, clarity, and robust design first; optimize performance only when guided by profiling and actual metrics.
50. **Boy Scout Rule**: Always leave the codebase, files, and functions cleaner, safer, and better documented than you found them.

## Architecture notes

```
packages/
├── core/          # @flexcrew/core — agent, tools, services, types (no React/Ink/Electron)
├── client/        # @flexcrew/client — shared React hooks (useAgentTurn, approval, etc.)
├── ui/            # @flexcrew/ui — shared design system (theme, primitives, shell parts) for desktop and web
└── tui/           # @flexcrew/tui — Ink terminal UI components

apps/
├── cli/           # flexcrew — commander entry, headless, print, bin
├── desktop/       # @flexcrew/desktop — Electron main + React/Tailwind renderer
├── web/           # @flexcrew/web — Vite + React web app (Supabase auth, talks to apps/server)
└── server/        # @flexcrew/server — Express 5 web backend (see docs/server-plan.md)
```

- `@flexcrew/ui` ships TypeScript source (no build step) consumed through Vite. Import everything from the `@flexcrew/ui` barrel; styles via `@flexcrew/ui/styles.css`; Tailwind via `presets: [@flexcrew/ui/tailwind-preset]` with the package's `src` added to `content`. Components there must stay host-agnostic: no `window.flexcrew`, no Electron, no imports from an app. Hosts pass data and handlers as props (e.g. `ModeSelect` takes its `options`). Desktop-only CSS (window dragging, Crew animations) stays in the desktop `index.css`. The chat message stack (`MessageBubble`, `MarkdownContent`, `ChatTranscript`, …) lives in `packages/ui/src/chat/`; hosts plug in file viewer, diagrams, model labels, attachment previews and read-aloud through `ChatHostProvider` (`ChatHostApi`, all optional; desktop's is `DesktopChatHost`, web's is just `modelLabel`). Chat view-model types (`ChatMessage`, `ToolOutputItem`) are defined in `@flexcrew/client/types/chat.ts` so the Electron main process can import them without UI code.

- Core internal imports stay relative (e.g. `../types/core.js`).
- Cross-package imports use `@flexcrew/core/...`, `@flexcrew/client/...`, `@flexcrew/tui/...`.
- Register tools in `packages/core/src/tools/registry.ts`; domain tools live in subfolders.
- Filesystem tools are unified under `src/tools/filesystem/`.
- Use `text_search` (not the removed `grep` tool) for content search.
- Adapters live inside their tool folder (e.g. `tools/search/adapters/`), not at the src root.
- Attachments from the renderer are untrusted (`main/attachmentValidation.ts`). `attachments:stage-blobs` accepts base64 contents only (`parseStagedBlobs`: no `sourcePath`, no directories, size caps). Copying from disk is reserved for the host file and folder pickers. `attachments:read-preview` reads only files inside `$FLEXCREW_HOME/attachments/` after symlinks (`resolvePreviewPath`). Messages may reference only files already staged for that chat (`validateExistingAttachments`).
- Global store: `~/.flexcrew/` (override with `FLEXCREW_HOME`). Per-project runtime data: `~/.flexcrew/projects/<project-slug>/` (sessions, langgraph, checkpoints, permissions, global mcp.json, tasks, exports).
- Project-local: `<project>/.flexcrew/skills/`, `plugins/`, `hooks/`, `mcp.json` (skills in system prompt; local MCP merged with global, local wins on conflicts). `/reload-plugins` hot-reloads without restart.
- Slash commands include `/compact`, `/resume`, `/init`, `/rewind`, `/permissions`.
- CLI: `-p/--print`, `-c/--continue`, `-r/--resume <name>`, `-n/--name`, `--output-format json`.

## Build and Execution
- Install dependencies: `pnpm install` (from repo root)
- Build all packages: `pnpm build` (builds JS/TS bundles only; does **not** auto-compile native helpers)
- Build Desktop Computer Use helper for current OS (required before `electron-builder` release packaging or after editing `native/desktop-control/`): `pnpm --filter @flexcrew/desktop build:native-helper` (dispatches to `:mac` / `:win` / `:linux` into `native/desktop-control/bin/`, which `electron-builder` copies via `extraResources`)
- Run tests: `pnpm test`. Note: `better-sqlite3` is rebuilt for Electron, so under plain Node the session store silently falls back to JSON files; verify SQLite behavior by running built code with `ELECTRON_RUN_AS_NODE=1 apps/desktop/node_modules/.bin/electron <script>`.
- CLI TUI: `pnpm start` or `pnpm --filter flexcrew start`
- Desktop dev: `pnpm dev:desktop`

## Native VM runtime architecture

- Code lives in `packages/core/src/execution/hypermachine/` (host) and `native/hypermachine/` (guest agent, macOS runner, build scripts). Obtain an installer only through `createRuntimeInstaller()` (`RuntimeInstaller.ts`); `NativeRuntimeInstaller` is the Apple Silicon implementation and Linux/Windows install explicitly selected local builds.
- Runtimes are immutable `versions/<uuid>` directories activated by one atomically replaced `current.json`; `readVersionedManifest` (`RuntimePointer.ts`) is the only pointer reader. Installers take `acquireInstallLock` (stale-lock recovery) and `pruneVersions` superseded versions after publishing.
- The host/guest protocol tags every request with an `id`; guests echo it. Cancel and timeout send an in-band `cancel` frame and keep the VM; only an unresponsive guest is torn down. Preserve this when changing `GuestProcessTransport` or `agent.py`.
- Hypervisor children get an allowlisted environment (`hypervisorEnvironment`) and a resolved binary path; never pass `process.env` through.
- Share rules are mirrored in TypeScript (`NativeSharePolicy.ts`), the Python agent and the Swift runner. Change them together and update `native/hypermachine/tests/share-vectors.json`, which drives both test suites.
- Release artifacts carry build-provenance attestations; verify with `gh attestation verify`.

## Desktop theming

- Themes live in `apps/desktop/src/renderer/src/lib/theme/`: `themes.ts` derives every CSS variable from a four-field seed (mode, background, accent, text); `themeController.ts` applies it to `<html>`, persists to localStorage and follows the OS; `hooks/useTheme.ts` is the React binding.
- Tailwind colors (`white`, `indigo`, `zinc`/`slate`/`gray`, `surface.*`, `brand.*`, `subtle.*`, status hues) resolve to `rgb(var(--c-*) / <alpha-value>)` in `tailwind.config.js`, so existing classes follow the theme. Use `text-brand-on` on solid accent buttons and `text-solid` on solid red buttons; never hardcode hex or `rgba(255,255,255,…)` in components or CSS.
- Shell: `ShellRail` (icon rail, hover tooltips, optional names) + `SessionSidebar` (mode dropdown, date-grouped chats). Pages use `components/shell/PageHeader.tsx`; mark any other draggable header with `.app-drag` (macOS hidden title bar; controls opt out automatically via `index.css`).
- Cross-component actions (open settings at a section, toggle chats, search, prefill composer) go through `lib/appCommands.ts` + `useAppCommands`; keyboard shortcuts live in `useGlobalShortcuts`.
- UI building blocks live in `components/ui/` (`AppDialog` for every dialog footer order, `Skeleton`/`SkeletonList`, `InlineError`, `EmptyState`). ⌘K opens `CommandPalette`; add entries in `hooks/usePaletteItems.ts`. Chat titles live in `sessions.title` (project SQLite; `name` stays the stable key) and reach the UI via `SessionTitlesContext`/`useSessionTitles`; chats can also be pinned/archived (`sessions.pinned`/`archived`), deleted (messages + rewind checkpoints; refused while that chat is running) and searched by message text (`SessionStore.search`, human/AI messages only) from the sidebar row menu (`SessionRow`, `ContextMenu`, `useSessionSidebar`); Settings → Chat history (`ChatHistorySettings`, `useChatHistory`, `lib/chatHistory.ts`) lists every chat across modes with filters, selection and bulk archive/restore/delete; batch calls live in `useSessionActions`. Display size/code font live in `lib/displayPrefs.ts`. Persist small UI state with `createPersistedFlag`/`persistedNumber`, never ad-hoc localStorage calls.
- Theme contrast is enforced by `lib/theme/contrast.test.ts`; add new text tokens to it.
- Custom themes are built in Settings → Appearance (`AppearanceSettings.tsx`, `useThemeEditor.ts`).

## Message editing and versions

- Editing a sent user message forks the conversation (ChatGPT-style): the old continuation is kept as an inactive version and a "‹ 2 / 3 ›" switcher appears on that message. Pure rules live in `packages/core/src/services/session/conversationBranches.ts` (id-keyed forks, nested forks, caps, sanitizing); never mutate branch stores outside it.
- `agent/lifecycle/messageVersions.ts` applies edits/switches: replace LangGraph thread state (`RemoveMessage(REMOVE_ALL_MESSAGES)`), then one atomic `saveBranched` (messages + `sessions.branches_json`), then memory; the graph is rolled back if the save fails. Requires `persistHistory` and a provider with `getBranches/saveBranched`.
- Desktop: `agent:edit-message` / `agent:switch-message-version` IPC (validated in `ipc/sessionHandlers.ts`); the edit runs inside `runTurn` via `edit.prepare()` only after guards pass. User `ChatMessage`s carry `sourceId` and `branch`. Renderer: `MessageBranchingContext`, `useMessageBranching`, `useUserMessageControls`, `UserMessageEditor`, `VersionSwitcher`, rules in `lib/messageEditing.ts`. Slash commands are not editable.

## Message queue (desktop and web)

- Messages sent while the agent is working are queued per chat and sent one at a time. Shared code lives in `packages/ui/src/chat/queue/` and is host-agnostic: `messageQueue.ts` (pure rules: order, cap, pause, promote, rekey), `useMessageQueue` (decides when to dispatch), `useQueueingComposer` (⌘/Ctrl+Enter = send now, edit a waiting message), `MessageQueueProvider`/`useMessageQueueApi`/`useMessageQueueHost`, and the `QueuedMessages` list. Hosts supply `send`, `interrupt`, `processing`, `blocked`; never copy these rules into an app.
- Behaviour: Enter queues while busy; "Send now" (row button or ⌘/Ctrl+Enter) stops the current turn and sends that message next; Stop and a failed turn hold the queue until Resume, but a new message typed while it is held still goes out. Commands (`isCommand`) are never made to wait. A message is only ever sent to the chat it was written in.
- `send` returns a `SendOutcome`: `started`, `busy` (kept and offered again) or `not-started` (kept and held). A message must never be dropped or sent twice, so report `started` for a turn that ran and then failed or was stopped.
- Desktop: one queue in `App.tsx`, typed in `lib/desktopQueue.ts`. Every composer submits through it (`InputBar`, `AskFinance`); pages with their own rules register a host (`useDataHubWorkflow` restores the browser first, `useFinanceAsk` sends through `finance:ask` and holds while the workspace is unsaved). `agent:send-message` returns `{ started, state }` (`sendUserMessage` in `main/agentHost/turns.ts`), and `runTurn` waits for a stopped turn's cleanup before starting the next one. Keep both when changing turns.
- Web: `useChatPage` owns the queue (attachments are upload ids; a new chat's waiting messages are rekeyed to its real id in `onCreated`).

## Voice, Call Mode & Desktop Crews

- Core rules live in `packages/core/src/services/voice/`: `voiceModels.ts` (default models, `provider:model` ids, vision/realtime support), `callEngine.ts` (where calls are offered, which engine a call uses), `speechBackends.ts` (dictation/TTS backend choice), `callState.ts`, `sentenceChunker.ts`, `offlineModels.ts` (pinned catalog), `kokoroVoices.ts`, and `types.ts`, which also holds the host↔client IPC contract types (`TranscribeAudioInput/Output`, `SynthesizeSpeechInput/Output`, `OpenAIRealtimeSessionInfo`, `GeminiLiveEvent`); `shared/types/voice.ts` only re-exports them. Voice prompts live in `prompts/voice/` (`callPrompt.ts`, `callSummaryPrompt.ts`, `transcriptionPrompt.ts`), not in services. Desktop Crew rules live in `services/crew/` (`characters.ts`, `approvals.ts`). Starting a voice call never mutates `ModelPicker`: Smart Auto pairs OpenAI/Google chat models with same-provider Live Voice (`openai-realtime` WebRTC or `gemini-live` WebSocket) and keeps Claude, Ollama, OpenAI-compatible, and Local CLI models on Cascade (`AudioWorklet` VAD → STT → `BaseAgent` turn with voice prompt addendum → streaming TTS).
- API keys remain host-only. The host-side services live in core `services/voice/server/` (never re-exported from `services/voice/index.ts`, which the renderer imports) and receive everything through ports (`ports.ts`: `VoiceSettingsPort` for credentials/preferences, `OfflineSpeechEngine` for the ONNX worker, bundled as `VoiceServiceDeps`); they must not import a host. Desktop wires them in `main/voice/voiceHost.ts`; a web host would supply its own adapters and keep the services server-side. `speechToText.ts` and `textToSpeech.ts` only choose the backend and fallback order; provider calls live in `server/adapters/` grouped by provider (`openai/` transcription, speech, realtime; `gemini/` transcription, live; `macos/say.ts`; `local/localSpeech.ts`; shared `http.ts`), and offline model files in `server/offline/`. OpenAI Realtime mints single-session ephemeral client secrets (`adapters/openai/realtime.ts`); Gemini Live holds the WebSocket on the host (`adapters/gemini/live.ts`). The `run_flexcrew_task` text the live models get is in `prompts/tools/voice/runFlexcrewTask.ts` (it is not a `CoreTool`; each live adapter wraps it in its provider's schema). STT & TTS support cloud (OpenAI/Gemini/compatible) and local offline ONNX inference in an isolated Electron `utilityProcess` (desktop `voiceOnnxWorker.ts` + `voiceOnnxManager.ts`, with core `server/offline/offlineModelStore.ts`, downloading Whisper Tiny/Base & Kokoro 82M transparently into `$FLEXCREW_HOME/models/voice/` with zero API key), plus `whisper-cli` and cross-platform native speech helpers in `native/voice-stt/{mac,win,linux}/` (`pnpm --filter @flexcrew/desktop build:voice-helper`).
- Dictation ("Type while speaking") works across all composers (`InputBar`, `AskFinance`, `SideChatPanel`) with caret-aware insertion and Push-to-Talk (`usePushToTalk`). Interactive Call appears in `Chat`, `Cowork`, `Code`, `Design`, and `Diagram` (`isCallSupportedForMode`); Finance & DataHub stay dictation-only in v1.
- Electron media & screen-capture permissions (`voicePermissions.ts`, `displayCapturePolicy.ts`) allow ONLY trusted top-level FlexCrew app frames—never DataHub remote web views. Tool calls bridged from Realtime (`voiceToolBridge.ts`) go through `sendMessage` and never bypass approvals.
- Desktop Crews (`main/crew/crewWindow.ts`, `crewBounds.ts`, `preload/crew.ts`, `renderer/crew.html`) run in a transparent click-through always-on-top window synchronized via `voicePresenceBus`, persisting edge-snapped coordinates and supporting a global OS toggle shortcut.
- Voice invariants:
  - The Crew window is sandboxed, cannot navigate, and is trusted under the `crew` scope. It may call only `CREW_ALLOWED_CHANNELS` (`ipcSecurity.ts`); keep that list in sync with `preload/crew.ts`. All preloads build as CommonJS (`.cjs`).
  - Target the app window through `main/windowRegistry.ts`, never `getAllWindows()`.
  - Renderer presence patches go through `sanitizePresencePatch`. The Crew avatar is read only from the managed copy in `$FLEXCREW_HOME/crew/` (`crewAvatar.ts`).
  - Validate voice IPC input in `ipc/voiceSchemas.ts`.
  - Write voice transcripts into history only through `ExternalTurnWriter` (`agent/lifecycle/externalTurns.ts`), never by pushing into `state.messages`.
  - Offline models are pinned (`revision`, per-file sha256/bytes in `offlineModels.ts`) and verified by core `server/offline/offlineModelDownloader.ts` before the install marker is written.
  - Explicitly chosen STT/TTS backends resolve to `'none'` when unavailable; never fall back to another provider.
  - Native STT helpers build into `native/voice-stt/bin/<platform>/` (packaged as `resources/voice-stt-bin/`) and are never resolved from `process.cwd()`.
  - Renderer call engines live in `renderer/src/lib/voice/engines/` behind `CallEngine`. Every start uses a generation/AbortController guard.
  - Composers get dictation only through `useComposerDictation`.
  - Cascade echo (`lib/voice/echoProtection.ts`): the mic pauses while FlexCrew speaks plus a short `SpeakerTail` (`cascadeMicGate` → `paused`), and the user cuts in with the Interrupt button or Space (`CascadeEngine.interrupt`). The `voiceInterruptBySpeaking` preference (for headphones) keeps the mic open so talking interrupts. There is no level-based echo filtering. `SpokenEchoFilter` drops transcripts that repeat FlexCrew in both modes. STT output always goes through `cleanTranscript`.
- Speaking speed: `voiceSpeechRate` (0.75–1.5×, rules in core `services/voice/speechRate.ts`) is applied on the host to OpenAI TTS (`speed`), Kokoro (`speed`), macOS `say` (`-r` wpm) and OpenAI Realtime (`audio.output.speed`). It is returned as `rate` for renderer browser speech. Gemini Live has no speed control. `voice:synthesize` accepts a validated `rate` override only for the Settings preview. Settings → Voice also has a microphone test (`MicTestPanel`, `useMicTest`, copy in `lib/voice/micTest.ts`) that reuses the dictation adapter.
- Read aloud: agent replies show a speaker button (`MessageActions` → `ReadAloudButton`, `useReadAloud`). One app-wide `ReadAloudPlayer` (`lib/voice/readAloud.ts`) plays one message at a time through `CascadeSpeechQueue`, using the reply voice and speech service from Settings → Voice. It is disabled during a voice call and stops when the message unmounts.
- Call summary: when a call ends, `useVoiceCall.endCall` sends the call transcript to `voice:summarize-call` (after any Cascade interrupt). Core `server/callSummaryService.ts` uses the rules in `services/voice/callSummary.ts` (skips tiny calls) and the prompt in `prompts/voice/callSummaryPrompt.ts`, asks the chat model via `askSideQuestion`, and appends the note through `appendExternalTurn`, only into the chat the call started in. The `voiceCallSummary` preference defaults to on.
- Read-aloud highlight: `VoicePlaybackQueue.enqueueEncoded` reports when each clip becomes audible. `CascadeSpeechQueue.onSentenceStart` drives `ReadAloudPlayer.sentenceIndex`. `useReadAloudHighlight` marks the sentence with the CSS Custom Highlight API (`::highlight(flexcrew-read-aloud)`, matching in `lib/voice/textHighlight.ts`) and never changes message markup.
- Crew approvals: the Crew answers only through `crew:resolve-approval` (`ipc/crewApprovalHandlers.ts` → `decideCrewApproval` in `main/crew/crewApprovals.ts`). The rules are: only the approval currently shown, `once` or `deny` only, a 750 ms arm delay for allow, and a host-computed `crewCanAnswer`. Approval kinds and their handling live in one place, core `services/agent/approvalPolicy.ts`, used by `approval.ts`, `approvalChoice.ts`, Act mode in `turns.ts`, the dialogs and the Crew. It defines `requiresExplicitDecision`, `actModeMustAsk` and `canAlwaysAllow`, and fails closed for unknown types. Never hard-code approval-type lists elsewhere. Crew-only rules (`canAnswerFromCrew`, the arm delay) live in core `services/crew/approvals.ts`: sensitive and high-impact (`file_delete`/`desktop_control`) kinds are main-window only.
- Settings: Voice (`VoiceSettings.tsx`, `useVoiceSettings`) and Desktop Crew (`CrewSettings.tsx`, `useCrewSettings`) are separate sections sharing `usePreferencesDraft` and the layout pieces in `SettingsCard.tsx`. Write copy for non-technical users: plain-language labels and explanations live in `lib/voice/voiceSettingsView.ts`, and engine/backend names stay under "Advanced". Shortcuts are recorded with `ShortcutField` (`lib/shortcuts/accelerator.ts`), never typed as accelerator syntax.

## Skills architecture

- Skills follow the open `SKILL.md` standard with progressive disclosure: the prompt carries only the generated `flexcrew` guide (`services/skills/GlobalSkillBuilder.ts`) plus a name/description catalog filtered by agent role; bodies load via `use_skill`, bundled files via `read_skill_resource`, discovery via `search_skills`.
- Tiers (low → high precedence): built-in (`packages/core/skills/`), plugin, user (`~/.flexcrew/skills/`), project (`<project>/.flexcrew/skills/`). Discovery lives in `services/skills/SkillRegistry.ts`; skill tools in `tools/skills/`.
- Skill scripts run only through the VM bridge (no Docker, no host fallback); VM network is off by default and needs user approval. Finance/DataHub get no skill tools unless explicitly allowed.
- Host shell commands run through `execution/protectedCommand.ts`, which hides the private skill folders at OS level. The macOS profile (`execution/seatbeltProfile.ts`) is deny-by-default: add an `allow` rule only for an operation development genuinely needs, never switch it to `(allow default)`, and never allow `lsopen`, `job-creation` or `appleevent-send` (each starts code outside the sandbox). Processes may see only their own sandbox, and the parents of a private folder cannot be renamed. `tests/unit/execution/seatbeltSandbox.test.ts` runs real commands in the real sandbox; extend it when changing the profile.

## Cowork connector architecture

- Connected-app workflows live in Cowork alongside documents, skills, research, and VM tools. There is no separate Integration desktop/CLI mode. Earlier `integration-*` histories reopen under Cowork without renaming saved messages; the legacy CLI/env mode name aliases Cowork.
- Reuse the existing MCP catalog, Settings → Connectors and workspace-scoped credential/OAuth services. Select the same Cowork workspace to reuse its connector configuration; never copy credentials across workspace boundaries.
- `services/connectors/agentPolicy.ts` defines connector-helper capabilities and Cowork guidance; `agentAccess.ts` checks discovered connector actions and scoped file paths. Explicit connector and additional-path approvals cannot be bypassed by Act mode, automatic-approval flags, or subagents. Normal Cowork file-write approvals and VM policy remain unchanged.
- Cowork retains its document/skill/VM/plugin capabilities. Apply configured tool restrictions to discovered tools after reload. Exclude raw `mcp_call` so discovered connector tools remain the checked entry point.
- Domain helpers (`email`, `calendar`, `meetings`, `crm`, plus the internal general connector role `integration`) inherit the Cowork workspace and only connector tools the parent can use. Helpers cannot regain blocked tools, use host shell/Git prohibited by Cowork, or delegate recursively. Their role policies remain stricter than the primary Cowork agent.
- Canonical workspace/symlink boundaries and ignored paths apply to file access. Additional paths need explicit conversation-scoped approval. Manage runtime configuration and credentials through Settings.
- `services/connectors/oauth.ts` owns public native OAuth authorization-code/PKCE, bounded callbacks, refresh, and revocation. HTTP/SSE attaches tokens only to the configured origin and does not replay failed SaaS actions. Stdio connectors own their authentication.
- `tokenStore.ts` keys token persistence by user home, workspace, connector, resource, and OAuth config; desktop supplies OS encryption and CLI uses private files. Credential generations protect disconnect from late refresh/sign-in.
- Run `pnpm --filter @flexcrew/core test:integration` and `pnpm --filter @flexcrew/core test:integration:native` (Node 22.18+ for native tests). Manual desktop/provider round-trip verification remains a separate release check.

## App control architecture

- `app_control` (one tool, `tools/appControl/`) lets primary Code and Cowork agents launch an Electron/Chromium app with a debugging port and test it over CDP. Rules live in `services/appControl/`, one concern per file: `launchPolicy.ts` (may this agent launch this command), `launchPlan.ts` (pure: exact command, port, throwaway profile), `approvalText.ts` (what the user is shown), `appLauncher.ts` (start the plan, wait for the port), `AppControlManager` (sessions per chat, limits, lifetime), `AppSession` (routes actions to pages), `elementRefs.ts` (ref staleness), `logBuffer.ts` (bounded logs), `launchEnvironment.ts` (env allowlist), `pageContent.ts` (untrusted-content markers). The manager depends only on `ports.ts`; `adapters/` holds Playwright (`connectOverCDP`), the process launcher and the Node host, and only `runtime.ts` picks them. Details: `docs/tool_execution.md`.
- Invariants: every `launch`/`attach` asks through the sensitive `app_control` approval kind and shows the exact command and environment; nothing may be added to a plan after approval. The debugging port is FlexCrew-chosen and loopback only. Children never inherit `process.env`. Launches go through `protectedCommand(..., { gui: true })`, which is why the plan turns Chromium's own sandbox off. `evaluate` is refused for attached apps. Refs are valid only for the latest snapshot and until navigation. Everything read from the app is wrapped with `untrustedPageContent`.
- Sessions end (process tree killed, profile deleted) on close, Stop, chat delete, app exit, quit and the runtime cap. Hosts call `closeAppControlForOwner` / `shutdownAppControl` from `services/appControl/runtime.ts`; do not import the tool into host code.
- Tests in `packages/core/tests/unit/appControl/` use the fakes in `fakes.ts`; `appControl.electron.test.ts` drives a real Electron app.

## Background browser architecture

- `web_browser` (one tool, `tools/webBrowser/`) lets primary Code and Cowork agents use the in-app browser without the browser pane being open. It is the **same page per chat** that the pane shows (same `DataHubBrowserService`, same profile): the agent works on it out of view, and opening the pane shows that page. Never build a second, separate browser for this. Details: `docs/tool_execution.md`.
- Core owns the port and rules: `types/backgroundBrowser.ts`, `services/browser/background/` (`urlGuard.ts` for allowed addresses and the per-request `LocalRequestGuard`, `accessPolicy.ts` for what each chat approved, `bridge.ts`). Desktop's adapter is `main/browser/backgroundBrowserHost.ts`, a thin wrapper over `dataHubBrowser.backgroundCommand`.
- Out of view means parked: `main/browser/backgroundParking.ts` holds a chat's `WebContentsView` in a window that is never shown normally. `DataHubBrowserService` (created with `{ parking }` for the app singleton only) parks a page when the pane hides or when it is created with the pane closed, and `setBounds` moves the same view back into the app window. Hiding the pane no longer pauses the page; scheduled-run monitors have no parking and keep the old pause-on-hide behaviour.
- A page in a hidden window is not painted, so every command on a parked page runs inside `BackgroundParking.run`, which exposes the window at 1% opacity, click-through and unfocusable (`backgroundSurface.ts` is the pure rule). Never call `show()` or `focus()` on that window, and never focus the app for a parked page.
- Invariants: only http/https; the first `open` per chat and every local or private address (by name, literal or DNS result) asks through the sensitive `web_browser` approval kind; while a page is parked, `LocalRequestGuard` cancels its requests to unapproved local hosts (pages shown in the pane are the user's browsing and are not filtered); `backgroundCommand` never uses the Connected Chrome backend; results are wrapped with `untrustedPageContent` (`services/agent/untrustedContent.ts`, shared with app control).
- While a page works out of view, `BackgroundBrowserChip` in the chat header says so and Show opens the pane (`open-browser` app command; rules in `lib/backgroundBrowser.ts`). A sign-in or CAPTCHA opens the pane automatically. Renderer IPC exposes only `background-browser:state`.
- Tests: core `tests/unit/backgroundBrowser/`; desktop `backgroundSurface.test.ts`, `lib/backgroundBrowser.test.ts`, and `pnpm --filter @flexcrew/desktop test:background-browser`, which runs the browser in real Electron (macOS verified; the out-of-view presentation is not verified on Windows or Linux).

## Finance architecture

- Finance is a dedicated `finance` mode with `finance-*` sessions. Its built-in tools are limited to `finance_analyze`, `finance_propose_edit`, and multiple-choice questions; injected MCP/plugin tools and general filesystem/shell tools are excluded.
- All draft edits (add/update/delete transaction, budgets, scenarios, rename) go through the pure functions in `services/finance/edits.ts`. UI forms, `finance_propose_edit` (which dry-runs each proposal against the bound snapshot), and proposal approval share them so limits match `FinanceStore.save`. Proposals never write; approval only changes the draft, and the user saves explicitly.
- Proposal approval is refused for another workspace, an older saved revision, or a changed target row. Card status is derived (`services/finance/proposals.ts`) from the open draft and durable decisions; "applied" is never persisted. Form text parsing lives in `forms.ts`, CSV exports in `exports.ts`. User-facing behaviour is documented in `docs/finance.md`.
- Core cash calculations, import mapping, budgets, scenarios, and persistence live in `packages/core/src/services/finance/`. Use integer minor units, explicit currency/date/direction mappings, and deterministic calculation services. Cash movement is not accounting profit.
- Saved workspaces persist as atomic, revision-checked documents under `$FLEXCREW_HOME/finance/workspaces/`. Importing starts a new draft; budgets and scenarios require an explicit workspace save. Failed imports/saves must preserve prior saved data.
- Finance agent turns bind an immutable saved workspace snapshot through `services/finance/context.ts`; scope it per session and cite source filenames/sheets, row IDs, periods, revisions, and calculations. Agent tools are read-only; editing and saving remain user actions.
- CSV/XLSX decoding runs in the host through `main/ipc/financeHandlers.ts`; XLSX formulas are rejected, not evaluated. Keep `FinancePage` as a composition root, catalog I/O in `useFinanceWorkspace`, and analysis/planning/conversation in separate components. Match the existing DataHub indigo styling.

## DataHub architecture

- DataHub is a dedicated agent mode. Its tools are limited to the built-in DataHub tools, web search, URL reading, and multiple-choice questions; Git, shell, general filesystem, delegation, and injected MCP/plugin tools are excluded.
- Desktop workflows execute the supported StepWright template subset through the same visible Electron browser. The native adapter does not use Playwright or the full StepWright runtime. Non-desktop execution requires a separately installed StepWright runtime.
- Browser lifetime and serialized ownership checks live in `apps/desktop/src/main/browser/datahubBrowser.ts`. Browser events, isolated DOM operations, page actions, and screenshot capture are separate modules beside it. Remote pages receive no application preload, Node, or IPC access.
- Browser-side DOM logic is authored as TypeScript in `main/browser/dom/` (selectors, recording, actions, runtime, and protocol types). Keep serialized factories self-contained: pass runtime dependencies explicitly rather than capturing module imports. `datahubDom.ts` is the only script-serialization boundary; agent arguments remain JSON data.
- Native visual controls are limited to the embedded page: screenshot-relative mouse movement/click/drag/scroll, focused typing, and bounded keyboard shortcuts. Reject stale image references after navigation, scrolling, or resizing; return fresh visual evidence after actions. Keep native input delivery, keyboard semantics, and lifecycle orchestration separate. Match agent input narrowly so real user takeover and Stop still interrupt automation.
- Native tabs are bounded and scoped per chat in `browserTabs.ts`. Only the selected entry receives automation/manual-pause events; reject switching during an active run or handoff. Keep draft/recording/capture state per tab and dispose all tabs/timers when closing a chat. Resolve hrefs through `browserLinks.ts` using the observed document base; address input has a separate host/path interpretation.
- Native linked extraction lives in `nativeLinkExtraction.ts`: snapshot parent rows/URLs before navigation, validate all URLs, preserve missing links as empty detail cells, propagate cancellation/navigation failures, and reject empty linked records. `follow` is a desktop-native extension and must fail clearly outside the native bridge. The human builder supports one link column and one detail-page level.
- Human template selection is owned by `browserTemplateBuilder.ts` and the isolated `dom/picker*.ts` factories. Native selection clicks must be intercepted before page handlers. Keep opaque selection IDs and selectors host-owned, recheck DOM identity before labelling, and require a fresh successful execution before explicit saving. Repeated fields use record-relative paths so missing values cannot shift rows.
- DataHub UI IPC routes live in `apps/desktop/src/main/ipc/datahubHandlers.ts`. Keep request routing separate from the implementations in `main/browser/` and the core application services.
- Visual run comparisons use `services/datahub/comparison/` for SQLite cache schema, batched disk-backed computation, and worker lifecycle. Desktop requests must dispatch through the worker IPC adapter, never compare full runs on the main/renderer thread. Keep request cancellation/progress renderer-scoped, publish results atomically, invalidate cached pairs on source mutation, and use the same SQLite runtime/module in host and worker to preserve WAL locking.
- Keep `DataHubPage` as a composition root. Catalog I/O, workflow orchestration, and native viewport synchronization live in dedicated hooks; sidebar layout, cards, tables, and confirmation dialogs live in separate components.
- Login/CAPTCHA handoffs suspend the same operation until explicit user continuation. Keep gate detection credential-free and self-contained in the isolated DOM factories. Exclude human authentication from recordings. Browser supervision/queue ownership lives in `browserRun.ts` and `browserQueue.ts`; cancellation/timeouts must preserve prior successful dataset rows and must not automatically replay clicks.
- Template repairs are verified pending proposals, never immediate agent-driven replacement. `templateHistory.ts` owns immutable definitions and proposals; `templateReviewService.ts` applies user review decisions transactionally with optimistic revision checks. Keep approval unavailable to agent tools.
- Core validation, verified template saving, and saved-template execution live in `packages/core/src/services/datahub/`. Agent tools and Electron IPC share these services. Save templates only when explicitly requested, and require successful validation with usable records before saving. Empty extractions must not be reported as successful saves.
- Templates, datasets, runs, and records persist in `$FLEXCREW_HOME/datahub/datahub.sqlite` (default `~/.flexcrew/datahub/datahub.sqlite`). Keep related writes transactional. Deleting a template preserves extracted datasets; deleting a dataset removes its records/run history, with UI confirmation required.
- DataHub recurring extraction is separate from conversational agent schedules. Core comparison, schedule leases/baselines, and durable alert storage live in `services/datahub/schedules/`; desktop cron/window supervision lives in `main/datahub/`. Require explicit UI enablement and a unique record identity. Keep unchanged runs quiet, preserve baselines on failure, serialize scheduled jobs, and dispose native views before parent monitor windows. Scoped browser bridges must never navigate the interactive tab.
- Streaming history persists partial assistant output during generation and recovers it on Stop/error. Preserve tool-call/result pairing when restoring conversations.


## Code Exploration Policy

Use jCodemunch-MCP tools for code navigation when the connector is available. Do not fall back to filesystem exploration while those tools are available. If the connector is unavailable, use filesystem tools with narrow searches and reads, respecting `.gitignore`, and continue the work.
**Exception:** Use `Read` when you need to edit a file — the agent harness requires a `Read` before `Edit`/`Write` will succeed. Use jCodemunch tools to *find and understand* code, then `Read` only the specific file you're about to modify.

**Start any session:**
1. `resolve_repo { "path": "." }` — confirm the project is indexed. If not: `index_folder { "path": "." }`
2. `suggest_queries` — when the repo is unfamiliar

**Finding code:**
- symbol by name → `search_symbols` (add `kind=`, `language=`, `file_pattern=`, `decorator=` to narrow)
- decorator-aware queries → `search_symbols(decorator="X")` to find symbols with a specific decorator (e.g. `@property`, `@route`); combine with set-difference to find symbols *lacking* a decorator (e.g. "which endpoints lack CSRF protection?")
- string, comment, config value → `search_text` (supports regex, `context_lines`)
- database columns (dbt/SQLMesh) → `search_columns`

**Reading code:**
- before opening any file → `get_file_outline` first
- one or more symbols → `get_symbol_source` (single ID → flat object; array → batch)
- symbol + its imports → `get_context_bundle`
- specific line range only → `get_file_content` (last resort)

**Repo structure:**
- `get_repo_outline` → dirs, languages, symbol counts
- `get_file_tree` → file layout, filter with `path_prefix`

**Relationships & impact:**
- what imports this file → `find_importers`
- where is this name used → `find_references`
- is this identifier used anywhere → `check_references`
- file dependency graph → `get_dependency_graph`
- what breaks if I change X → `get_blast_radius`
- what symbols actually changed since last commit → `get_changed_symbols`
- find unreachable/dead code → `find_dead_code`
- class hierarchy → `get_class_hierarchy`

## Session-Aware Routing

**Opening move for any task:**
1. `plan_turn { "repo": "...", "query": "your task description", "model": "<your-model-id>" }` — get confidence + recommended files; the `model` parameter narrows the exposed tool list to match your capabilities at zero extra requests.
2. Obey the confidence level:
   - `high` → go directly to recommended symbols, max 2 supplementary reads
   - `medium` → explore recommended files, max 5 supplementary reads
   - `low` → the feature likely doesn't exist. Report the gap to the user. Do NOT search further hoping to find it.
3. **One-call shortcut for a concrete task** — `assemble_task_context { "repo": "...", "task": "..." }` returns a single token-budgeted, source-attributed context capsule. It auto-classifies the task (explore / debug / refactor / extend / audit / review), auto-extracts anchor symbols, and runs the intent-appropriate sequence of the tools below end-to-end — so you get the whole context in one request instead of chaining the primitives by hand. Prefer it over a manual chain when the task is well-defined; fall back to step 1's routing when you need to decide *whether* the feature exists first.

**Interpreting search results:**
- If `search_symbols` returns `negative_evidence` with `verdict: "no_implementation_found"`:
  - Do NOT re-search with different terms hoping to find it
  - Do NOT assume a related file (e.g. auth middleware) implements the missing feature (e.g. CSRF)
  - DO report: "No existing implementation found for X. This would need to be created."
  - DO check `related_existing` files — they show what's nearby, not what exists
- If `verdict: "low_confidence_matches"`: examine the matches critically before assuming they implement the feature

**After editing files:**
- If PostToolUse hooks are installed (Claude Code only), edited files are auto-reindexed
- Otherwise, call `register_edit` with edited file paths to invalidate caches and keep the index fresh
- For bulk edits (5+ files), always use `register_edit` with all paths to batch-invalidate

**Token efficiency:**
- If `_meta` contains `budget_warning`: stop exploring and work with what you have
- If `auto_compacted: true` appears: results were automatically compressed due to turn budget
- Use `get_session_context` to check what you've already read — avoid re-reading the same files

## Model-Driven Tool Tiering

Your jcodemunch-mcp server narrows the exposed tool list based on the model you are running as. To avoid wasting requests on primitives when a composite would do, always include `model="<your-model-id>"` in your opening `plan_turn` call.

Replace `<your-model-id>` with your active model:
- Claude Opus variants → `claude-opus-4-7` (or any `claude-opus-*`)
- Claude Sonnet variants → `claude-sonnet-4-6`
- Claude Haiku variants → `claude-haiku-4-5`
- GPT-4o / GPT-5 / o1 / Llama → use the model id as printed by your runner

The `model=` parameter rides on the existing `plan_turn` call — it does **not** add a separate tool invocation. If `plan_turn` is not appropriate for a non-code task, call `announce_model(model="...")` once instead.

## Web app and server

- Full plan, decisions and run instructions: `docs/server-plan.md` and `docs/web-app.md`. Local stack: `pnpm --filter @flexcrew/server supabase:start`, then `pnpm --filter @flexcrew/server dev` and `pnpm --filter @flexcrew/web dev`.
- `apps/server` layout is `core/` (config, container, ports, shared middleware, `app.ts`), `lib/` (adapters: Postgres, Supabase JWT, AES secret box, S3, Docker sandbox, LangChain model factory) and `apps/<feature>/{routes,controllers,service,model,validations}`. Feature code depends on ports in `core/ports/`; only `core/container.ts` picks adapters. Every query is scoped by the authenticated `user_id`, and other users' ids must behave exactly like missing ones (404).
- The web agent uses its own small loop (`apps/runs/service/agentLoop.ts`) and **not** `BaseAgent`: core's `BaseAgent` relies on process-global state (`setParentAgentContext`, `configureTools`, `setProviderCredentialResolver`, env-var API keys) that is unsafe with concurrent users. Reuse core only after that state is made per-agent.
- Provider keys are BYOK: AES-256-GCM encrypted in `provider_keys`, never returned, never read from the process environment. User-supplied model base URLs pass `lib/llm/urlGuard.ts` (SSRF guard). Calls go through `lib/llm/guardedFetch.ts`, which checks the resolved IP at connect time (DNS-rebinding safe) and refuses redirects.
- Agent shell commands run only in `DockerSandbox` (no network, read-only root, dropped capabilities, CPU/memory/pid limits, unprivileged user, symlinks not synced back). The API process never executes them itself. The `Sandbox` port takes and returns file sets, so production uses `RemoteSandbox` + the separate runner service (`src/runner/`, Docker target `runner`, needs its own host); never give the API image a Docker socket.
- Tests: `pnpm --filter @flexcrew/server test` (unit) and `test:integration` (needs local Supabase + Docker). `pnpm --filter @flexcrew/server dev:fake-llm` starts an OpenAI-compatible stand-in on :9099 for trying the product without a real key.

- Chat history is a tree: `chat_messages.parent_id` + `chats.active_leaf_id`; editing a user message forks from its parent and `listMessages` returns the active path with version info. Runs are cross-instance: events go to `run_events`, ownership is a heartbeat on `runs` (`runs_one_active_per_chat` unique index), cancel is a flag the owner polls (`RunSupervisor`). Attachments are validated by magic bytes in `AttachmentService`; the model sees text files inlined (`modelText`) and images as image blocks only on the turn they were sent.
- Deployment and operations: `docs/deploy.md`. CI for the server integration tests: `.github/workflows/web-integration.yml`.

## Design architecture

- Design mode state is one `DesignDocument` per chat (`services/design/designCanvasStore.ts`): artboards hold absolutely positioned `DesignElement`s (x/y relative to `parentId`). Types, including prototype and animation fields, live in `packages/core/src/types/design.ts`.
- **Layout verification** is pure and shared: `services/design/designLayout.ts` estimates wrapped text size, then reports overlaps, text overflow/clipping, out-of-bounds and tiny text with concrete fixes (`checkArtboardLayout`); `fitTextHeights` and `stackChildren` (the `auto_layout` tool argument) correct layouts deterministically. `update_design_canvas` always runs them and appends a `[LAYOUT PROBLEMS]`/`[LAYOUT OK]` report, and `validate_design` includes them. Content layers in different frames are compared in artboard coordinates, padded boxes (checkbox/icon with a label) are checked against their padding, and the standalone `find_design_overlaps` tool reports every collision with rectangles and fixes (the agent must run it until clean). `update_design_canvas` targets a newly added artboard, prunes the empty starter artboard, and accepts `remove_artboard_ids`. Font stacks always get a generic fallback (`designFonts.ts`). Deliberate overlaps are marked `allowOverlap`. Change the heuristics only together with `tests/unit/design/designLayout.test.ts`.
- **Prototype and motion**: elements carry `interactions` (click -> navigate/back/open-url), `hover`/`pressed` states and `animation` (preset or keyframes). Flow rules are in `designPrototype.ts`; all animation/state CSS is built only in `designMotion.ts` (`designElementClass`, `buildMotionCss`) and used by both the canvas and the HTML export. Values reaching CSS/HTML pass `safeCssValue`/`esc`/`safeExternalUrl`; never interpolate agent text into markup elsewhere.
- **Exports**: `fig`, `xd`, `svg` plus `html` (`designHtml.ts`): one self-contained interactive prototype. The desktop "Play" preview renders the same page in a sandboxed iframe (`allow-scripts allow-popups` only), so the preview and the export cannot drift.
- **"Code it" handoff**: core `designHandoff.ts` owns the package (`<code workspace>/.flexcrew/design-handoff/<design chat>/` with `design.json`, `prototype.html`, `conversation.md`, `brief.md`) and a one-line first message. `brief.md` holds the Code agent's instructions (read the files, ask the framework once with `ask_multiple_choice`, implement screens, routing, transitions, hover states and animations), a deterministic conversation summary (`summarizeConversation`, no model call) and the format guide; the brief, design, conversation and prototype are attached to the message (chips for the user, inlined and truncated for the model, full copies on disk). The desktop adapter is `main/designHandoff.ts` (IPC `design:handoff-to-code`): it needs an idle design chat with content, asks for the code folder if none is set, writes the package, opens a new code chat with `createSession('build', undefined, { keepWorkspace: true })` and starts the turn with those attachments without awaiting it. The design chat width is resizable (`useResizablePanel`, key `flexcrew.design.chatWidth.v1`). Renderer: `useDesignHandoff`, `CodeItButton` (header) and `DesignHandoffBanner` (chat). Hosts must reuse the core service, not rebuild the prompt.
- Prompts: role rules in `prompts/tools/roles/design.ts` (spacing rules, build interactive and animated designs by default), tool docs in `prompts/tools/design/`.

## Code workspace (desktop parity)

- Build order and decisions: `docs/desktop-parity-plan.md` (its "Progress" table says what has shipped). User-facing behaviour: `docs/code-workspace.md`. Add a short entry here for each feature as it lands.
- Desktop unit tests beside source (`apps/desktop/src/**/*.test.ts`) run with core's Vitest through `pnpm --filter @flexcrew/desktop test:unit` (part of `test`); `apps/desktop/tests/` keeps using `node --test`.
- **Deep links**: `shared/deepLinks.ts` is the only `flexcrew://` parser (pure, rejects unknown routes, extra parameters and over-long values). `main/deepLinks.ts` holds the rules (`openDeepLink`: prompt is only pre-filled, a folder must exist and be confirmed, nothing starts while the host is busy) and the startup queue; `main/deepLinkHost.ts` is the Electron adapter. The renderer only receives a validated `DeepLinkAction` on `deep-link:open` (`useDeepLinks`). A new route needs a parser case, a rule in `openDeepLink` and tests in both `deepLinks.test.ts` files.
- **Terminal and Run on command blocks**: core `services/terminal/` owns the user's terminal behind ports (`ports.ts`): `TerminalManager` (tabs per chat, one command per tab, caps, bounded output, lifetime), `commandLine.ts` (what counts as one runnable command), `terminalEnvironment.ts` (env allowlist, never `process.env`), `outputBuffer.ts`; `adapters/pipeProcess.ts` runs a line with the user's login shell over pipes and `adapters/vmProcess.ts` runs it in the Cowork VM through `VmBridge.runProtectedCommand`; only `runtime.ts` picks adapters. A pty adapter (`node-pty`, plan section 3a) replaces `pipeProcess` behind the same port. Invariants: a command starts only from the user's click (IPC `terminal:run`), never from a tool; the host derives chat, folder and target (`main/terminal/terminalRequests.ts`: Code = host, Cowork = VM, other modes refuse); a chat can never reach another chat's tab; the terminal is the user's, so it is not wrapped in `protectedCommand`; agents only read it through `read_terminal` (primary Code/Cowork, output wrapped with `untrustedPageContent`). Hosts call `closeTerminalsForOwner` / `shutdownTerminals`. UI: `CodeBlock` shows Run when the host supplies `ChatHostApi.runCommand` and `runnableCommand` accepts the block (`packages/ui/src/chat/lib/runCommand.ts`, `useRunCommand`); desktop drawer is `TerminalDrawer` over `useTerminal` / `useTerminalDrawer` and the pure `lib/terminal/terminalView.ts`.
- **Real-app checks**: `pnpm --filter @flexcrew/desktop test:code-workspace` drives the built app in Electron against a local model fixture; add a block there for each workspace feature. The renderer build dedupes `react`/`react-dom` (`electron.vite.config.ts`); without it the built window is blank.
- **`/context` breakdown**: `ContextState.tokenBreakdown` is the one estimate (`totalTokensEstimate` sums it), split into system, tools, skills, files and messages; `context/breakdown.ts` shapes, formats and validates it. The skills share needs the skills section of the prompt, so every `setSystemPrompt` call passes `buildSkillsPromptSection(agent)` (`agent/prompt/builder.ts`).
- **Chat cards**: a structured result travels as a ```` ```flexcrew-card ```` block (`services/cards/chatCards.ts`: type allowlist, size cap). A command returns one when `ctx.ui.supportsCards` is set (desktop), otherwise text. Hosts draw cards through `ChatHostApi.renderCard` (desktop: `components/cards/renderChatCard.tsx`). Message text is untrusted and a model can write the same block, so every card type has a validator that recomputes what it shows, an invalid card falls back to a code block, and a card never grants anything: a button on a card must go through the same checked path as the typed request.
- **Permission modes**: `PermissionMode` is `ask | accept-edits | plan | act`. The one rule is `permissionModeDecision(mode, type)` in `approvalPolicy.ts` (`allow | ask | block`); sensitive and unknown kinds ask in every mode; never add mode checks elsewhere. `requestApproval` applies it from the agent's own `config.permissionMode`: `block` returns before `permissions.json` (an allow rule cannot defeat Plan mode), `allow` applies after it (a deny rule still wins); the desktop handler in `turns.ts` repeats the same call only for requests without an agent context. `present_plan` (`tools/orchestration/presentPlan.ts`, primary Code/Cowork only) is the only way core leaves Plan mode: it asks through the existing Q&A handler (`Question.detail` carries the plan) and switches to `accept-edits` or `ask` via `changePermissionMode` (`services/agent/permissionMode.ts`), which hosts follow with `onPermissionModeChange`; anything but an exact known answer keeps Plan mode, and it never offers `act`. The agent is told its mode per turn (`permissionModePromptNote` in `invoke.ts`), not in the system prompt. Hosts changing the mode must set both their config and `agent.config.permissionMode` (desktop: `applyPermissionMode`). Menu copy: `lib/permissionModes.ts`.
- **Model fixtures in tests**: an OpenAI-style response `id` becomes the assistant message id, and LangGraph replaces a message that has the same id. A fixture must return a new id per response or tool calls silently end the turn (`scripts/test-code-workspace.mjs` scripts tool calls with `script = [{ tool, args }, 'text']`).
- **Editable file pane**: core `services/workspace/fileEditing.ts` owns the rules and disk work (`openWorkspaceFile`, `saveWorkspaceFile`): path inside the scope's roots after symlinks, never a filesystem root, `isBlocked` paths cannot open, `isIgnored` paths, anything under `.flexcrew/`, binary, oversized and read-only files open view-only, and a save names the `FileRevision` (mtime + sha256) it was based on. A changed hash returns `conflict` and writes nothing unless `override` is set; a deleted file is a conflict, never re-created; writes are atomic (temp + rename, mode kept). Desktop: `files:open` / `files:write` (`workspaces.ts` `editableScope`: all viewable roots open, only what the open chat's `Workspace` accepts is writable) and one edit snapshot per time a file is opened (so auto-save cannot evict the agent's snapshots). Renderer: pure `lib/fileEditor.ts` reducer, `useFileEditor` (debounced auto-save, flush on close, stops at a conflict), `FileViewerModal` is markup only. Never write a workspace file from the renderer by any other route.
- **Screenshot capture**: `main/capture/`. Pure rules in `captureGeometry.ts` (region clamp, pixel mapping, size cap, names, source-id shape, `mayRequestScreenshot`); Electron work in `screenCapture.ts` (`capture:list-sources`, `capture:source`, `capture:region`); `captureHost.ts` wires the open chat, the global shortcut (`screenshotShortcut` preference, synced at startup and after settings are saved) and delivery of shortcut captures (`capture:attached`). Images are staged only through `stageAttachmentBlobs`, for the chat the host says is open, and are never sent. The region overlay is a transparent sandboxed window (`regionOverlayPage.ts`, `preload/capture.ts`) trusted under the `capture` scope: it may call only `CAPTURE_ALLOWED_CHANNELS`, its message is accepted only from the overlay that is open right now and is re-validated with `normalizeRegion`; keep the list in sync with the preload (`ipcSecurity.test.ts` checks both preloads against their allowlists). macOS without Screen Recording returns `permission-needed` and reads nothing. Renderer: `lib/screenshot.ts` reducer, `useScreenshotCapture`, `ScreenshotDialog`, `AddAttachmentMenu.onScreenshot`.
- **Real-app test gotchas** (`scripts/test-code-workspace.mjs`): Electron exits with status 0 when the launcher's timeout stops it, so the launcher checks `result.error` first; never `await` `executeJavaScript` on a window the call itself destroys; real text input (`webContents.insertText`) needs the window shown and focused; a hidden window does not repaint, so `shot()` calls `showInactive()`; system capture is faked there (`desktopCapturer.getSources`, `getMediaAccessStatus`) so the test never reads the real screen.
- **Per-session agent state (`AgentScope`)**: `agent/scope.ts`. One scope per chat carries what used to be module globals: approval handler and project root, question handler, the turn's stop controller, todos, tool workspace and the VM/desktop/desktop-control bridges. It travels in `AsyncLocalStorage` (`withAgentScope`); `BaseAgent.invoke` and `wrapAgentTool` enter `agent.scope` when it is set. Accessors read the scope first and fall back to the module-level value, which stays only for one-agent hosts (CLI, tests): `requestApproval`, `currentToolSignal` / `createRunSignal` / `abortRun` / `clearRunSignal` / `isRunAborted`, `getSessionTodos` / `setSessionTodos`, `CoreTool.workspace`, `getQAHandler`, `getVmBridge` / `getDesktopBridge` / `getDesktopControlBridge`. A field left `undefined` falls back; `null` means explicitly none. A host stopping a chat from outside its turn calls `abortScopeRun(scope)`. New per-turn state must be a scope field with a fallback, never a new module global; `tests/unit/agent/scope.test.ts` runs two interleaved turns and must keep proving they cannot see each other.
- **Provider limiter, budgets, session runtimes**: `services/llm/providerLimiter.ts` (per `limiterKey(provider, credential)`: concurrency cap, `Retry-After`, jittered backoff, a pause shared by every caller of the key; time/sleep/random injected) and `services/budget/usageBudget.ts` (`findBudgetBreach`, `BudgetGate`, `raisedLimit`) + `dailyUsageStore.ts` are reached only through `AgentScope` (`providerLimiter`, `beforeModelCall`, `onModelUsage`, `onProviderWait`); `llm/modelRequests.ts` is the single place model calls pass through them, and a stream holds its slot until its last chunk. `agent/sessionRuntime.ts` (`SessionRuntimeRegistry`) builds one scope + gate + usage per chat with one limiter and one day total per host. Desktop: `main/agentHost/sessionRuntimes.ts` attaches `runtime.scope` to the booted agent (`session.ts`); state carries `usage` and `budgetPause`; `agent:budget-resume` / `agent:budget-raise` act on the open chat (Raise writes only the four limit preferences, so it works mid-turn); `BudgetPauseBanner`; the message queue is `blocked` while paused. A paused chat is a waiting turn, never a stopped one. With a scope attached, the host must read todos from `agent.scope.todos` (see `state.ts`), not `getSessionTodos()`. The host still drives one process-wide run signal; moving turns to `beginScopeRun` is part of the `SessionHostRegistry` work.
- **Parallel chats (desktop session hosts)**: `main/agentHost.ts` builds one `DesktopHost` (`createDesktopSession` + `createDesktopTurns`) per chat that needs one; `main/agentHost/sessionHostRegistry.ts` holds the rules (pure, tested with fakes): the open chat is `hosts.active`; a chat that is still working when another is opened or started is parked and keeps running; opening a parked chat brings its own host back (`reused`), an idle host is reused in place; a parked host is disposed (`disposeBoot`, never `shutdownBoot`) when its turn ends and reported as finished until opened; `canStart` enforces `maxRunningSessions`. `agentSession` and `turns` in `agentHost.ts` are proxies to the open chat's modules, so never destructure them at module load (use the forwarding functions). Every request to show another chat goes through `session.initAgent`, whose `routeInit` dep asks the registry. Per-chat turn state: approval and question handlers live on the chat's `AgentScope` (`installHandlers`, re-pointed by `showHost`), the stop signal is `beginScopeRun`/`abortScopeRun`, pending approvals are replayed when a chat is reopened. Events of a background host are not sent to the window; `hostEmit` only updates `agent:session-activity` (`shared/sessionActivity.ts`: running, finished, waiting) which drives the sidebar dots (`SessionRow.status`) and the inbox (`WaitingInbox`, a list only: answering always happens in the chat's own dialog, through `approvalPolicy.ts`). Only `BACKGROUND_MODES` (build, cowork, chat) park; Design/Diagram/DataHub/Finance still rely on process-wide context (`DesignCanvasStore.setContext`, `withDataHubBrowserContext`, `withFinanceContext`) and need those moved to `AgentScope` first. The renderer clears per-chat live state when `state.sessionName` changes (`useDesktopAgent`). Not done: `sessionName` on every `agent:*` call, split view, live events for a background chat's transcript (it catches up from saved history when opened).
- **Worktree per chat**: core `services/worktree/`: `branchNames.ts` (slug, prefix validation; no Node imports because `preferences.ts` and so the renderer load it; keep it that way), `worktreeNames.ts` (paths), `git.ts` (argument-array `git`, allowlisted env, never prompts), `worktreeInclude.ts` (`.worktreeinclude`: only Git-ignored regular files, never outside the repository), `sessionWorktrees.ts` (`createSessionWorktree` at `<repo>/.flexcrew/worktrees/<slug>` on `<prefix>/<slug>` with a metadata file and an `info/exclude` entry; `worktreeWork` = uncommitted files + commits since `baseCommit` that are on no remote; `removeSessionWorktree` returns `needs-confirmation` until the caller passes back exactly the `WorktreeWork` the user was shown; `idleWorktrees`), `worktreeIndex.ts` (chat → worktree pointer in `$FLEXCREW_HOME/worktrees.json`). `ensureWorktree` (CLI `--worktree`, `.worktrees/`) is unchanged. Desktop rules: `main/worktrees/worktreeHost.ts` (toggle state, `enable` only for an idle Code chat with no messages, `resolveFolder` used by `session.switchSession` through the `resolveCodeFolder` dep, `cleanup`, `sweepIdle` which never removes a worktree that holds work, is open or is working). IPC `worktree:enable` / `worktree:cleanup`; state carries `worktree`; the terminal uses the worktree path. Renderer: `WorktreeToggle`, `lib/worktree.ts`, cleanup on archive in `useSessionActions` with `WorktreeLossDialog`. Never remove a worktree by any other route, and never pass `--force` without a confirmed loss.

