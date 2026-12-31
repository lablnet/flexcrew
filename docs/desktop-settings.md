# Desktop settings

Choose **Settings** at the bottom of the icon rail, or press ⌘, (Ctrl+, on Windows and Linux).
Settings opens as a full page over the app. First launch opens provider setup
when there is no configured default provider/model. Setup can be skipped; starting
a conversation without a configured provider opens it again.

Provider cards retain their own in-memory drafts while Settings remains open.
Switching cards does not discard entered keys, discovered models, or enabled selections.
Save an individual provider on its card, or use **Save all & close** to save every edited
provider before leaving (**Save and continue** in first-launch setup). The first saved provider becomes the default
unless another provider is explicitly selected as the default.

The temporary-key checkbox is off by default when secure storage is available. Leaving it
off saves the key encrypted across app restarts; turning it on keeps the key only until
the app closes. Unchecking it later and saving persists an existing temporary key securely.

## Storage

Settings live in `$FLEXCREW_HOME/settings/` (normally `~/.flexcrew/settings/`):

- `config.json`: versioned settings, default provider/model, endpoints, plugin preferences, opaque credential IDs.
- `credentials.enc`: encrypted credential values, protected by Electron `safeStorage`.

macOS uses Keychain-backed protection; Windows uses DPAPI; Linux requires a supported
system secret store. The insecure Linux `basic_text` backend is rejected. When secure
storage is unavailable, provider keys can be kept for the current app session only.
Session keys are lost when the app exits. Saved keys are never returned to the renderer.
Encrypted credentials are machine/user dependent; copying the files to another machine
does not constitute a portable credentials backup.

If `credentials.enc` cannot be unlocked, usually because another installation of FlexCrew wrote it, no key can be saved, since every save reads the file first. Models & providers then shows **FlexCrew can’t unlock the keys saved on this computer** with a **Start fresh** button. It renames the file to `credentials.enc.bak-<time>` (it is never deleted) and lets keys be saved again. Every key, token and password in the old file has to be entered again. The rename is refused while a chat or schedule is running (`CredentialStore.locked` / `startFresh`, IPC `settings:start-fresh-credentials`).

Files are replaced atomically with private permissions. Provider saves check a revision;
stale changes must be reloaded. The desktop never loads `.env` files or imports environment credentials, models, or
preferences. Configure everything in Settings. The CLI retains its separate environment
configuration. `FLEXCREW_HOME` remains an optional launch-time data-location override;
normal OS variables such as PATH are used only for operating-system integration.

## Providers and models

OpenAI, Anthropic, Google Gemini, Ollama, and custom OpenAI-compatible endpoints reuse
the existing LangChain adapters. Provider APIs supply the model lists, with pagination,
connection timeouts, manual model IDs, refresh and an app-session cache. The model library
supports individual on/off switches, enable/disable all, saved model names, and a default
model per provider. Chat pickers show enabled models only. Lists exclude
known non-chat models; availability and advanced capabilities still depend on the provider.
Model discovery verifies authentication/listing, not inference permission or tool support.

Manual model IDs are a separate optional input and do not change the default model while
typing. They add an existing provider model by exact ID; they do not create or download a
model. IDs missing from the discovered list are labelled unverified. Forgetting a saved
key removes the local credential after explicit saving, not the provider account's API key.
Replacement keys can be saved directly without first forgetting the previous key.

The Anthropic card's **Workspace ID** is needed only for a key made for a whole organization. Such a key gets a 400 asking for the `anthropic-workspace-id` header on every request until the ID is entered. A key made inside a workspace leaves it empty.

Saving the Anthropic, OpenAI or Gemini card with a new key (or, for Anthropic, a changed Workspace ID) first asks the provider for its model list, the same free request **Test connection & refresh models** makes, and sends the Workspace ID with it. A key the provider refuses, an organization key without a workspace and a workspace ID the provider does not recognise are not saved, and the card says which it was. When the provider cannot be reached the key is saved as before, so being offline never blocks Settings (`checkCredentials` in `settingsService.ts`, `KeyRefusedError` in `providerDiscovery.ts`).

When a turn fails because of the provider, the chat shows one plain sentence instead of the provider's raw reply. This covers a refused key, a key that needs a workspace, no credits, a model the key cannot use, rate limits, overload, and saved keys that cannot be unlocked. When the fix is in Settings, the error card has an **Open settings** button. The rules live in core `services/llm/providerErrors.ts` (`describeProviderError`, `turnErrorMessage`, `errorOpensModelSettings`) and read only the status, the error type and a few known markers. The provider's own text is never shown. They apply to every mode, Side Chat, chats beside the open one and in their own window, and schedule runs. Unknown errors keep their own message. The hint added when a model cannot be created is host-specific (`setModelSetupHint`): the CLI names the environment variables, and the desktop points to Settings.

Gemini errors use allowlisted structured reason codes to explain invalid keys, API/service
restrictions, and project prerequisites without logging raw provider messages or secrets.

Provider and model selectors appear in the chat composer. Switching rebuilds the
agent graph while retaining conversation/context and session identity. Changes are refused
while a task, schedule run, or integration reload is active.
Provider and preference saves prepare the replacement runtime before committing to disk.
Preparation or write failures leave the previous runtime, settings revision, and credentials intact.
The composer offers separate searchable provider and model dropdowns. Choosing a provider
applies its saved default (or first enabled model), then opens that provider's model list.
Search matches display names and model IDs. Arrow keys, Enter and Escape are supported;
disabled models are excluded and both controls are disabled during an active turn.

**Effort.** When the chosen model supports it, an effort menu sits next to the model picker in the composer: Default, Low, Medium, High, Extra high and Max. It saves the **Effort** preference in Settings → Agent & generation, so, like the model, it applies to every chat and mode. It is sent as each provider's own control (core `services/llm/effort.ts`):
- Claude Opus from 4.5 on, Sonnet from 4.6 on and the Claude 5 models get `output_config.effort`, with adaptive thinking turned on for Opus 4.6 to 4.8 and Sonnet 4.6, which do not think by default.
- OpenAI reasoning models (o-series, GPT-5 family) get `reasoning.effort` (Low to High).
- Claude Code gets `--effort`.

A level a model lacks is sent as the nearest lower one (Max on GPT-5 is High). Models without a control (Gemini, Ollama, OpenAI-compatible servers, other CLIs, older Claude models) hide the menu. Effort does not change the temperature. `/effort <level>` changes it for the open chat until settings change.

Assistant replies show their captured model ID beside FlexCrew, including during streaming.
The provider-qualified ID is available on hover. Model provenance is stored in assistant
message metadata and survives session restore and later model changes. Older messages without
recorded provenance remain unlabelled rather than inheriting the current model.

Model inputs use a separate history copy: foreign or untracked reasoning blocks and
provider-specific reasoning signatures are excluded when switching models. Same-model
signed thinking and tool-call/result pairing are retained. Saved replies are never rewritten
by this request preparation, and incomplete unsigned Claude thinking is not sent back.

The context badge estimates tokens in the conversation, system instructions and tool schemas;
it is not billing usage. Its limit follows the selected model: a Settings override takes priority,
then saved provider metadata (Anthropic max_input_tokens, Gemini inputTokenLimit, compatible context_length, or for Ollama
the model's maximum capped at 32,768 tokens, or its running allocation from /api/ps when that is larger), then built-in model defaults. Unknown/local limits are explicitly
marked as estimates. Refresh models and save the provider to update discovered limits. Switching
models recalculates the percentage without clearing the conversation. The tooltip identifies
the active model and limit source. For reported or overridden Ollama windows, numCtx is passed
to the adapter to keep generation and context budgeting aligned.

Ollama detection probes IPv4 and IPv6 using direct host HTTP, then checks the executable
and common installation locations on Windows, macOS, and Linux. Installation and server
reachability are distinct states. Pasted `/api/tags`, `/api`, and `/v1` addresses are normalized. Missing installations show official installation
instructions. Installed models come from `/api/tags`. FlexCrew never silently installs Ollama
or downloads models. HTTP is supported for loopback endpoints; remote endpoints require HTTPS.
The visible Ollama form refreshes its status every five seconds, so starting the server
does not leave an old unreachable result on screen. Hidden forms do not poll.

## Local CLI agents

FlexCrew can detect and connect existing command-line coding agents installed on your machine:

- **Claude Code (`claude-cli`)**: Uses the `claude` CLI binary with full tool bridging and image input support.
- **Cursor Agent (`cursor-cli`)**: Uses `agent` or `cursor-agent` CLI binary.
- **Antigravity CLI (`antigravity-cli`)**: Uses the `agy` CLI binary.
- **Codex CLI (`codex-cli`)**: Uses the `codex` CLI binary with full tool bridging and image input support.
- **Grok Build (`grok-cli`)**: Uses the `grok` or `grok-build` CLI binary.

Cursor, Antigravity and Grok Build connections are chat only, with text input and no FlexCrew tools.

### Discovery & Environment
The desktop settings service scans standard paths across macOS, Windows, and Linux (including `/usr/local/bin`, `/opt/homebrew/bin`, `~/.local/bin`, `AppData`, and application resource bundles). When installed, local agents can be connected with a single click under **Use an installed agent** in **Settings → Models & providers** or configured as the active provider.

### Ephemeral Turn-Level MCP Tool Bridge
For the CLI agents that support tools (Claude Code and Codex), FlexCrew spins up a lightweight ephemeral loopback MCP server (`openTurnToolServer` in core `services/mcp/turnServer.ts`) scoped strictly per turn. This exposes FlexCrew's active workspace tools (file read/write/edit, text search, diffs, terminal execution) to the local CLI subprocess, with process-tree cleanup and session deadlines ensuring clean termination on stop or timeout.

How a CLI turn behaves:
- **No fixed time limit.** A turn stops only when the CLI has been quiet for five minutes, with no output and no tool call. A running FlexCrew tool (a long test run) does not count as quiet. The turn also stops after an hour of work, and time spent answering an approval does not count (`localAgents/deadline.ts`). The error says what happened, and "continue" picks the work up again.
- **Notes stay where they were written.** What the CLI writes between its tool calls streams live and is kept in the conversation as a short note before the steps that followed. The reply is only the CLI's final answer, so the notes are not repeated at its top. The runner sends one `answer` at the end, and `LocalAgentModel` makes only that the saved reply.
- **Reads run in parallel.** The CLI may run several tools that only read at the same time (the read-only specialist's set, `EXPLORE_ALLOWED`). Anything that writes, runs a command or asks you still runs alone.
- **No hidden helpers.** Tools that start another FlexCrew agent (`spawn_subagent`, `delegate_to_*`) are not offered through the bridge, because that agent would have no workspace tools there.
- **Other chats stay usable.** A chat whose CLI turn is running keeps working in the background when you open another chat, like any other chat. Changing that chat's own folder or mode still waits for the turn.
- **Windows.** Shell commands are refused while protected skill folders exist, because FlexCrew has no sandbox for Windows (`execution/protectedCommand.ts`). This applies to every model, not only CLIs.

## Preferences

General, Agent & generation, Permissions & workspace, Browser & network, and Virtual machines
sections expose saved configuration for generation limits, context compaction, instruction
prompts, tool allow/block lists, workspace access, browser timeouts, encrypted proxy
authentication, and native VM paths. Generation changes apply between turns. Workspace
access changes apply to newly opened chats. In Browser & network, save any number of named
proxy profiles, choose one active proxy, or select No proxy while retaining the saved list.
Passwords are encrypted and existing single-proxy settings are retained as an Existing proxy
profile. Proxies apply only to DataHub’s built-in browser; Connected Chrome uses Chrome’s
own proxy settings. Close and reopen the built-in browser after saving proxy changes.
The Browser engine card picks where the agent's browser commands run: the Embedded Browser or
Connected Chrome. The chosen one has a solid border, a check mark and "Selected", and it
applies from the next command. Every result the agent gets names the browser that ran it, so
it can tell you truthfully. The choice also applies while the Browser pane is closed. When
Connected Chrome is chosen but not connected, the agent says so instead of using the built-in
browser. One chat at a time can use the agent's tab in Chrome, and in Private mode the agent stays
in the built-in browser. Page snapshots in both browsers list the
page's h1 to h3 headings in order.

General controls are exercised by `test:general-settings` against actual Electron startup
and model turns using an isolated local API fixture. Start in applies on the next launch.
Streaming controls incremental renderer events while complete answers still appear when
disabled. Token usage visibility updates after saving across chat headers. History-off
stops both transcript and graph-checkpoint writes, retaining the current conversation in
memory. The checkpoint store is shared by every chat of a project, so this is decided per chat
(`FileCheckpointSaver.keepInMemory`): other chats saving never write a history-off or incognito
chat to disk, and a chat that turns history off keeps the checkpoints it had saved before. Re-enabling history applies to a new chat and never saves earlier private turns
retroactively. Existing saved chats are not deleted. Detailed diagnostics writes bounded,
opt-in model timing/outcome metadata to `runtime-diagnostics.jsonl` in the project's global
store, excluding prompts, answers, credentials, tool arguments, and raw errors.

## Accessibility

Settings → Accessibility collects the choices that make FlexCrew easier to read and use. They apply at
once, are saved on this device (`flexcrew.accessibility.v1` in the window's local storage) and need no
open chat.

- **Font.** Default (the system font), Atkinson Hyperlegible Next (made for low vision) or OpenDyslexic.
  Both fonts are bundled with the app under the SIL Open Font License, so they work offline. Code, diffs
  and the terminal keep the code font.
- **Text size.** Compact, Default, Large and Larger (14 to 20 px root size). It is the same setting as
  Appearance → Interface size. Default (16 px) gets a little denser, down to 14 px, in a very small or zoomed-in window.
- **Wider text spacing.** More space between letters, words and lines, in the spirit of WCAG 1.4.12.
  Code keeps its grid.
- **Underline links**, so links are not shown by colour alone.
- **Reduce motion.** Match system, On or Off. On stops animations, transitions and smooth scrolling;
  Off keeps them even when the system asks for less motion.
- **Increase contrast.** Match system (`prefers-contrast: more`), On or Off. Secondary text moves
  halfway to the text colour, which reaches 7:1 on every built-in theme, and borders reach 3:1. It works
  with custom themes too.
- **Always show the focus outline.** A thicker outline also after a click, not only for the keyboard.
- **Announce replies** (on by default). A screen reader hears when a reply in the open chat finishes,
  or when FlexCrew needs an approval or an answer. Opening another chat announces nothing.

The rules are pure in `lib/accessibility/accessibilityPrefs.ts` and `turnAnnouncements.ts`;
`accessibilityController.ts` applies them to `<html>` as attributes that the shared styles act on, and
passes contrast to the theme (`themeController.setMoreContrast`, `deriveThemeVariables(seed, { moreContrast })`).
Script-driven scrolling uses `smoothScroll()` so it follows Reduce motion. The real-app group
`accessibility` checks every choice in the built app, that text still fits with the largest combination,
and the announcement.

## Market data

**Settings → Market data** turns on live prices and exchange rates for Finance. It is off by
default. Exchange rates come from Frankfurter and need no key. Prices need your own Twelve Data
or Alpha Vantage key, stored encrypted like model keys and never sent back to the renderer.
See [Finance → Markets and portfolio](finance.md#markets-and-portfolio).

## Integrations

Plugins reuse `PluginManager` and its reload lifecycle. Add a trusted plugin folder, reload,
and enable/disable installed plugins. Disabling removes its registered commands/tools on reload.
Plugin preference scope is app-wide; plugin discovery still uses the current workspace.

Connectors are the remote-service view of MCP configuration, not a separate duplicate store.
Add one from the searchable **Connector Catalog** or with **Add Custom MCP**. Connectors that
use OAuth have **Sign in / reconnect** and **Disconnect account** buttons.
HTTP, SSE, and local executable servers use the existing MCP services.
User configuration lives in `$FLEXCREW_HOME/mcp.json` and applies to every project; project-local
entries (`<project>/.flexcrew/mcp.json`) override it. Editing an existing server preserves its scope. Newly entered headers
and environment values are encrypted and referenced from MCP configuration. Existing
plaintext MCP credentials are preserved until explicitly replaced.

MCP references require the desktop credential resolver; the CLI fails clearly on such
references rather than treating an opaque ID as a credential. Reload executes explicitly
configured local server commands. There is no plugin marketplace, and plugins are never installed automatically.

Desktop startup does not wait for MCP discovery. Connections initialize in the background
with at most five handshakes in progress. Settings refreshes their queued, connecting,
connected, failed, or disconnected status once per second while open. Each handshake and
tool discovery share a ten-second deadline. Available tools are activated at the next turn
boundary, keeping an active conversation's tool graph stable. Reloading integrations or
switching workspaces cancels the old queue and discards late results. CLI bootstrap keeps
waiting for discovery so its first prompt includes the available MCP tools.

## Validation

- `pnpm --filter @flexcrew/desktop typecheck`
- `pnpm --filter @flexcrew/desktop test:settings` (offline Electron UI smoke test)
- Core tests cover settings persistence, secret storage boundaries, discovery, and live model switching.

Cloud discovery tests use mocked responses; UI smoke tests use isolated temporary storage
and mocked IPC. Native credential protection and Ollama installation detection should also
be exercised on release builds for each operating system.

### Automatic chat names

General → **Automatically name new chats** is on by default. After the first text
message in a new chat, a separate background request generates a short title and
updates the sidebar immediately. A custom title is never overwritten. Slash commands,
automatic follow-ups, Side Chat turns and chats with history off do not trigger naming.
Only the first 2,000 characters of that first message are used, with no attachments,
conversation history or tools. A failed naming request leaves the existing title intact.

When enabled, **Model for chat names** offers your enabled API models. Leaving it on
Automatic uses `openai:gpt-5.4-nano`, `anthropic:claude-haiku-5-5`, or
`google:gemini-3.5-flash-lite`, according to the chat's provider. Ollama, local CLI agents
and OpenAI-compatible providers use the chat's configured model. Automatic naming never
switches to another provider after a failure. This setting is also shown during onboarding,
after connecting a model and before the first-prompt screen.
