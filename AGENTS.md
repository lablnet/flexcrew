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

## Architecture notes

```
packages/
├── core/          # @flexcrew/core — agent, tools, services, types (no React/Ink/Electron)
├── client/        # @flexcrew/client — shared React hooks (useAgentTurn, approval, etc.)
└── tui/           # @flexcrew/tui — Ink terminal UI components

apps/
├── cli/           # flexcrew — commander entry, headless, print, bin
└── desktop/       # @flexcrew/desktop — Electron main + React/Tailwind renderer
```

- Core internal imports stay relative (e.g. `../types/core.js`).
- Cross-package imports use `@flexcrew/core/...`, `@flexcrew/client/...`, `@flexcrew/tui/...`.
- Register tools in `packages/core/src/tools/registry.ts`; domain tools live in subfolders.
- Filesystem tools are unified under `src/tools/filesystem/`.
- Use `text_search` (not the removed `grep` tool) for content search.
- Adapters live inside their tool folder (e.g. `tools/search/adapters/`), not at the src root.
- Global store: `~/.flexcrew/` (override with `FLEXCREW_HOME`). Per-project runtime data: `~/.flexcrew/projects/<project-slug>/` (sessions, langgraph, checkpoints, permissions, global mcp.json, tasks, exports).
- Project-local: `<project>/.flexcrew/skills/`, `plugins/`, `hooks/`, `mcp.json` (skills in system prompt; local MCP merged with global, local wins on conflicts). `/reload-plugins` hot-reloads without restart.
- Slash commands include `/compact`, `/resume`, `/init`, `/rewind`, `/permissions`.
- CLI: `-p/--print`, `-c/--continue`, `-r/--resume <name>`, `-n/--name`, `--output-format json`.

## Build and Execution
- Install dependencies: `pnpm install` (from repo root)
- Build all packages: `pnpm build`
- Run tests: `pnpm test`
- CLI TUI: `pnpm start` or `pnpm --filter flexcrew start`
- Desktop dev: `pnpm dev:desktop`

## Finance architecture

- Finance is a dedicated `finance` mode with `finance-*` sessions. Its built-in tools are limited to `finance_analyze` and multiple-choice questions; injected MCP/plugin tools and general filesystem/shell tools are excluded.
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
