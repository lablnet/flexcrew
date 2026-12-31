# Setup & Configuration Guide

This guide details how to configure, set up, and run `flexcrew` across both the **Terminal CLI (TUI)** and the **Desktop UI (Electron)** using environment variables and configuration files.

---

## 1. Prerequisites

- **Node.js**: `v22.x` (the version CI uses)
- **pnpm**: `v10.x` or higher (`npm install -g pnpm`)
- **Git**: Installed and available in PATH
- **Model Access**: Either an API key (Anthropic, OpenAI, Gemini) or a local LLM runner (Ollama, vLLM, LM Studio)

---

## 2. Installation & Build

Clone and install dependencies from the monorepo root:

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Build all packages and apps
pnpm build
```

> [!TIP]
> **Desktop / Electron Native Modules:**
> If running the Desktop app or SQLite checkpointers, `better-sqlite3` must match Electron's Node ABI. If you encounter native module errors or run Electron for the first time, run:
> ```bash
> pnpm --filter @flexcrew/desktop rebuild:electron
> ```

> [!IMPORTANT]
> **Desktop Computer Use Native Helper (Release & Local Builds):**
> `pnpm build` only compiles TypeScript/Vite bundles—it does **not** automatically compile the OS-specific Desktop Computer Use helper binary (`native/desktop-control/bin/<platform>/flexcrew-desktop-helper`), which is gitignored.
> When packaging Electron for release with `electron-builder` (or after editing `native/desktop-control/`), build the helper for your current OS first so `extraResources` bundles it into `resources/native-bin/`:
> ```bash
> pnpm --filter @flexcrew/desktop build:native-helper
> ```
> (Platform-specific scripts: `build:native-helper:mac` via `swiftc`, `build:native-helper:win` via `dotnet`, and `build:native-helper:linux` via `cargo`.)

> [!NOTE]
> **Optional native speech helper (voice dictation and calls):**
> Voice works without it (offline Whisper or a cloud key), but you can let FlexCrew use the operating system's own speech recognition. Build it for your OS into `native/voice-stt/bin/<platform>/` (gitignored; packaged as `resources/voice-stt-bin/`):
> ```bash
> pnpm --filter @flexcrew/desktop build:voice-helper
> ```
> (`:mac` via `swiftc`, `:win` via `dotnet`, `:linux` via `cargo`.) Then restart `pnpm dev:desktop` and check it with **Settings → Voice → Test microphone**. See [Voice guide](voice.md).

> [!TIP]
> **Linux: `onnxruntime-node` install 404.** The offline voice runtime tries to download optional CUDA GPU binaries on Linux x64. FlexCrew runs voice models on the CPU, so skip it:
> ```bash
> ONNXRUNTIME_NODE_INSTALL_CUDA=skip pnpm install
> ```

> [!IMPORTANT]
> **Restart the desktop dev server after main-process changes.** `pnpm dev:desktop` reloads the window but not the Electron main process. After pulling changes to `apps/desktop/src/main`, `preload`, or core services used by main (for example new settings), stop and start it again, or new settings are silently dropped on save.

---

## 3. Environment Configuration (`.env`)

The CLI loads its configuration with `dotenv` from the nearest `.env` file, looking in your working directory and then in its parent folders. With `--project`, that project's `.env` is loaded as well and wins. Values in `.env` override variables already set in your shell.

The desktop app does not need this file: it asks for a provider on first launch and keeps keys in its own encrypted settings. For the CLI, create a `.env` file with the settings below. Git ignores it.

### Essential Settings

```env
# ==============================================================================
# Model Selection (Unified format: <provider>:<model-name>)
# ==============================================================================
FLEXCREW_MODEL=anthropic:claude-sonnet-5-6

# Temperature (0.0 to 1.0, default 0.2)
FLEXCREW_TEMPERATURE=0.2

# ==============================================================================
# API Keys (Provide keys matching your provider)
# ==============================================================================
ANTHROPIC_API_KEY=sk-ant-...
# OPENAI_API_KEY=sk-...
# GOOGLE_API_KEY=AIzaSy...
```

---

## 4. Provider Examples

### A. Local Ollama (No API Key Required)

1. Start Ollama and pull your desired model:
   ```bash
   ollama serve
   ollama pull llama3.2
   ```
2. Configure `.env`:
   ```env
   FLEXCREW_MODEL=ollama:llama3.2
   ```

### B. Anthropic Claude

```env
FLEXCREW_MODEL=anthropic:claude-sonnet-5-6
ANTHROPIC_API_KEY=sk-ant-api03-...
```

### C. OpenAI & OpenAI-Compatible Endpoints (vLLM, LM Studio, Ollama OpenAI)

For standard OpenAI:
```env
FLEXCREW_MODEL=openai:gpt-5.4-nano
OPENAI_API_KEY=sk-proj-...
```

For custom local/hosted servers (e.g. LM Studio, vLLM, text-generation-webui):
```env
FLEXCREW_MODEL=openai:your-model-name
OPENAI_BASE_URL=http://127.0.0.1:1234/v1
OPENAI_API_KEY=dummy
```
*(Or use namespaced variables `FLEXCREW_OPENAI_BASE_URL` and `FLEXCREW_OPENAI_API_KEY`)*.

### D. Google Gemini

```env
FLEXCREW_MODEL=google:gemini-3.5-flash-lite
GOOGLE_API_KEY=AIzaSy...
```

---

## 5. Runtime & Behavior Variables

You can customize execution behavior and limits in `.env`:

| Variable | Default | Description |
|----------|---------|-------------|
| `FLEXCREW_HOME` | `~/.flexcrew` | Base folder for everything FlexCrew stores: sessions, checkpoints, permissions, skills and more (see [storage.md](storage.md)) |
| `FLEXCREW_AUTO_APPROVE_SHELL` | `false` | When `true`, automatically executes shell commands without prompting |
| `FLEXCREW_AUTO_APPROVE_EDITS` | `false` | When `true`, automatically writes file edits without approval |
| `FLEXCREW_STREAM` | `true` | Enable real-time token streaming |
| `FLEXCREW_AUTO_COMPACT` | `true` | Automatically summarize history when token threshold is reached |
| `FLEXCREW_AUTO_COMPACT_THRESHOLD`| `0.85` | Trigger auto-compaction when context window reaches 85% capacity |
| `FLEXCREW_SUPERVISOR` | `false` | Enable supervisor to automatically delegate tasks to specialist subagents |

---

## 6. Running the Applications

### 1. Terminal UI (CLI)

Interactive full-screen React Ink interface:

```bash
# Start the interactive CLI TUI
pnpm start

# With explicit model override:
pnpm start -- -m openai:gpt-5.4-nano

# Continue last session:
pnpm start -- -c

# Run in headless mode:
pnpm start -- --headless

# One-shot command:
pnpm start -- -p "Summarize src/index.ts"
```

### 2. Desktop UI (Electron App)

Launch the full desktop app (Chat, Cowork, Code, Design, Diagram, DataHub, and Finance):

```bash
# Start Electron in development mode (with Vite HMR)
pnpm dev:desktop

# Preview built production package
pnpm start:desktop
```

---

## 7. Troubleshooting

- **`better-sqlite3` Native Module mismatch**:
  If you see `Error: The module was compiled against a different Node.js version`, run:
  ```bash
  pnpm --filter @flexcrew/desktop rebuild:electron
  ```
- **Permission errors on tools**:
  Inspect or reset permission policies in `~/.flexcrew/projects/<slug>/permissions.json` or use `/permissions` inside the agent.
- **Model not recognized**:
  Ensure the prefix format is exact: `provider:model` (e.g. `anthropic:...`, `openai:...`, `ollama:...`, `google:...`).

### Repairing the desktop runtime

`pnpm dev:desktop` verifies the Electron executable before compiling the app. If the runtime is missing or partially extracted, startup runs Electron's checksum-verified installer. It also checks SQLite under Electron and rebuilds an incompatible native binding. Failed native rebuilds preserve the previous binding. A normal launch does not repeat the download.

To repair the runtime and native modules explicitly:

```sh
pnpm --filter @flexcrew/desktop rebuild:electron
pnpm dev:desktop
```

The repair needs network access to GitHub and free disk space. `ELECTRON_SKIP_BINARY_DOWNLOAD` is respected for build-only installation; unset it before launching desktop. A failed download stops startup with a repair message rather than the generic `Electron uninstall` error.
