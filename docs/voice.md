# Voice, calls, Read aloud & Desktop Crew

FlexCrew Desktop lets you talk instead of type. This guide covers using voice, setting it up, and building the optional native helpers. For the technical rules (security invariants, module ownership) see the **Voice, Call Mode & Desktop Crews** section of [`AGENTS.md`](../AGENTS.md).

---

## 1. What you can do

| Feature | What it does | Where |
|---|---|---|
| **Dictation** | Types what you say into the message box, at the cursor. You check it, then send. | Microphone button in Chat, Ask Finance, side chat and the Crew; or hold your hold-to-talk shortcut (default `Alt+Space`) |
| **Voice call (your chat model)** | A spoken conversation with the model you picked (Claude, Ollama, OpenAI, …): speech → text → your model → spoken reply. Uses your project context, tools and approvals. | Phone button in Chat, Cowork, Code, Design and Diagram |
| **Live voice call** | OpenAI Realtime or Gemini Live hears and answers in one stream; fast, and you can interrupt mid-sentence. Workspace tasks are handed to FlexCrew. | Same phone button, when an OpenAI or Google key is saved |
| **Screen & camera** | Share a screen, window or camera during a call. Live calls watch continuously; chat-model calls attach a snapshot each time you finish speaking. "Snap & Ask" asks about the current frame. | Call controls |
| **Call summary** | After you hang up, a short note (Summary / Decisions / Follow-ups) is added to the chat. Tiny calls are skipped. | Automatic; turn off in Settings → Voice |
| **Read aloud** | Speaks any agent reply in your chosen voice and speed, highlighting the current sentence. | Speaker button under each reply |
| **Desktop Crew** | A floating companion that shows progress, takes quick prompts and dictation, controls calls, and answers simple approvals. | Settings → Desktop Crew |

Finance and DataHub support dictation only, not calls.

---

## 2. Quick setup

1. Open **Settings → Voice**.
2. In **Is voice ready?**, press **Allow** for the microphone if needed.
3. Under **Your microphone**, pick the microphone and the language you speak, then press **Test microphone** and say something. It shows what FlexCrew heard.
4. Under **FlexCrew's voice**, choose a voice and a **speaking speed**, then press **Listen**.
5. Press **Save changes** (the bar floats at the bottom of the window while there are unsaved changes).

That is enough for dictation and calls with any chat model using your computer's built-in speech or your cloud keys.

### Which call do I get?

**Settings → Voice → Voice calls**:

- **Automatic (recommended)**: a live voice when your chat model is OpenAI or Gemini and that key is saved; otherwise your chat model listens and answers out loud. It never silently swaps your model.
- **Always use my chat model**: every call uses your chat model.
- **Always use live voice**: pin OpenAI or Google. Needs that API key; the option is greyed out without it.

You can also switch a single call from the engine menu at the top of the call screen.

### Speakers vs headphones

On speakers, the microphone **pauses while FlexCrew talks**, so it can't hear itself. Press **Interrupt** (or **Space**) to cut in. With headphones you can turn on **Interrupt by talking (headphones)** and simply start speaking.

---

## 3. Offline voice (free & private)

Optional downloads in **Settings → Voice → Offline voice**:

- **Whisper Tiny, Base, Small and Large v3 Turbo**: speech-to-text, from fastest to most accurate. Tiny (about 45 MB) and Base (about 80 MB) suit any computer; Small (about 250 MB) is clearly better with accents and other languages; Large v3 Turbo (about 1.1 GB, needs roughly 2 GB of memory) comes closest to the cloud services but is slower on older computers. Choose the one in use with **Use this one**; if it is not downloaded, the most accurate downloaded model is used.
- **Kokoro**: a natural-sounding voice for replies.

After the one-time download, speech is processed on your computer and never uploaded. Models are pinned to a fixed revision and every file is checked (SHA-256 and size) before it is used; they are stored under `$FLEXCREW_HOME/models/voice/` (default `~/.flexcrew/models/voice/`). Models downloaded by builds before this check show as **not installed** and need to be downloaded once more.

---

## 4. Building the native speech helper (developers)

Besides the offline models, FlexCrew can use the operating system's own speech recognition through a small native helper (`flexcrew-stt`). It is optional: without it, dictation uses offline Whisper or a cloud key. `pnpm build` does **not** build it.

```bash
pnpm --filter @flexcrew/desktop build:voice-helper        # current OS
pnpm --filter @flexcrew/desktop build:voice-helper:mac    # Swift (Xcode command-line tools)
pnpm --filter @flexcrew/desktop build:voice-helper:win    # .NET SDK (dotnet)
pnpm --filter @flexcrew/desktop build:voice-helper:linux  # Rust (cargo)
```

Output goes to `native/voice-stt/bin/<platform>/` (gitignored). In development the app looks there; packaged builds ship it as `resources/voice-stt-bin/<platform>/` via `electron-builder` `extraResources`. The helper is never looked up relative to the current working directory.

| OS | Engine | Notes |
|---|---|---|
| macOS | Apple Speech (on-device) | Refuses to fall back to Apple's servers unless `--allow-server` is passed (FlexCrew never passes it). The first run shows the macOS Speech Recognition permission prompt. |
| Windows | Windows speech recognition (System.Speech) | Requires the .NET SDK to build. |
| Linux | whisper.cpp / `whisper-cli`, Vosk or PocketSphinx, if installed | Falls back through the engines it finds. |

**To check the helper, use Settings → Voice → Test microphone** after restarting `pnpm dev:desktop`. Under *Advanced*, "Offline on this computer" shows whether the helper was found. Avoid running the helper directly from a terminal on macOS: macOS checks the permissions of the app that launched it (your terminal), which has no speech-recognition description, so the helper may be stopped before it starts.

---

## 5. Development notes

- **Restart `pnpm dev:desktop` after main-process changes.** The dev script reloads the window but not the main process; for example, a new preference is dropped on save until the main process restarts.
- **Linux installs and CUDA.** `onnxruntime-node` tries to download optional CUDA GPU binaries on Linux x64 during install. FlexCrew runs the models on the CPU, so CI sets `ONNXRUNTIME_NODE_INSTALL_CUDA=skip`. Do the same locally if `pnpm install` fails with a 404 from `onnxruntime-node`:
  ```bash
  ONNXRUNTIME_NODE_INSTALL_CUDA=skip pnpm install
  ```
- **Tests.** `pnpm --filter @flexcrew/desktop test` runs the voice, Crew and attachment suites under Node (`node --import tsx --test`). Core voice rules are covered by `pnpm --filter @flexcrew/core exec vitest run tests/unit/services/voice.test.ts tests/unit/services/voiceServer.test.ts`. The host-side services (speech-to-text, text-to-speech, live voice, offline models, call summary) live in `packages/core/src/services/voice/server/` and get settings and the offline worker through ports; the desktop app wires them in `apps/desktop/src/main/voice/voiceHost.ts`.
- **Packaging.** `onnxruntime-node` and `sharp` are loaded at runtime and unpacked from the asar archive. Verify a packaged build (`electron-builder`) before a release.

---

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| "Voice input isn’t set up yet" when you press the mic or call button | Nothing can turn speech into text yet. FlexCrew checks this before it starts listening, so nothing you say is lost. Press **Download Whisper Tiny (75 MB)** for free offline speech (progress shows in Settings → Voice), or add an OpenAI or Google Gemini key. A live call (OpenAI or Gemini) does not need it. On Windows and Linux the built-in system speech needs the native helper (§4), so a dev run without it relies on Whisper or a cloud key. |
| "Microphone blocked" | Allow FlexCrew in your OS privacy settings (macOS: System Settings → Privacy & Security → Microphone), then restart the app. |
| Microphone test hears nothing | Pick the right microphone in Settings → Voice and check it isn't muted. |
| Test hears sound but no words | Speak closer and more clearly, or set the language you speak. |
| "… is selected in Voice settings but not configured" | A service you picked under Advanced has no key or isn't downloaded. Choose **Automatic** or add the key / download the model. |
| FlexCrew answers itself on speakers | Keep **Interrupt by talking** off on speakers; it is meant for headphones. |
| No live voice option | Add an OpenAI or Google API key in Settings → Models & providers. |
| A setting jumps back after saving in dev | Restart `pnpm dev:desktop` (see §5). |
| Offline model shows "not installed" after updating | Download it again; older unverified copies are not used. |

---

## 7. Privacy & safety

- API keys never leave the desktop app's main process. OpenAI live calls receive a short-lived session secret; the Gemini connection is held by the main process.
- Nothing is captured from your screen or camera until you choose a source in a call, and a picked source expires after 10 seconds if unused.
- Anything a call asks FlexCrew to do in your workspace goes through the normal approval flow.
- The Desktop Crew runs in a locked-down window. It can answer only the approval currently shown, only with **Allow once** or **Deny**, after a short delay. Sensitive and high-impact approvals (network access, connected apps, files outside your project, deleting files, controlling other apps) must be reviewed in the main window.
