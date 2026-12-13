# Flex Pilot: complete Freefall parity plan

Status: in progress on branch `feat/flex-pilot`. Updated on 17 December 2026 to require complete parity, superseding the earlier MVP scope, and again the same day to add OpenAI Skydive as the product benchmark. The core rules (grammar, safety gate, confirmations, session, planner and task loops, decision port), one run on this computer through the desktop-control bridge, and a desktop dialog are built and tested; the checklist's [Progress](flex-pilot-parity.md#progress) section lists what each row has and lacks. A task can be spoken in the dialog, a live voice call can start and stop Flex Pilot, and the Desktop Crew shows a run with Stop. Since then: `open` and `copy`, the element table, repeating the last scroll, ending a run on the emergency stop or a takeover, an on-screen overlay for drawings and Guide, changing a running task (steering), a pace setting, handing a finished task to a chat, a text-only run history with Dry-run replay, standing instructions and per-app notes, a "Model for Flex Pilot" setting, a readiness check, spoken answers for spoken tasks, usage counted against the open chat's limits, a global Flex Pilot shortcut, and a test that no screenshot or typed text is stored. The CLI, the protocol, the other platforms, MCP access, local speech models, routines and onboarding are not started.

Reference baseline: clean local Freefall checkout at commit `4ddb9ab5ba59b7576f63ae4d8a7423344bd25bee`. The extracted [reference surface](flex-pilot-reference-surface.json) pins provider aliases, decision backends, CLI declarations, config fields, MCP tools, protocol events and drawing contracts. It is generated, not hand-written: `python3 -I scripts/pilot-reference-surface.py <freefall checkout> > docs/flex-pilot-reference-surface.json` reads the checkout with `ast`/`json` only and imports nothing from it. At this commit it records 20 planner aliases (14 backends), 11 decision aliases (6 backends), 4 live backends, 9 MCP tools, 34 protocol events, 7 client capabilities, 50 config fields and 12 CLI parsers (including `notes add`/`notes remove` and `update`, which `update.py` registers). Options added through loops or computed names are not expanded; the source audit still covers them. New upstream changes require a deliberate baseline update and a regenerated file.

Product benchmark: **OpenAI Skydive** (ChatGPT for macOS, launched 14 December 2026). Freefall describes itself as an open-source alternative to Skydive, so Freefall is the parity *baseline* because its source and contracts can be checked, and Skydive is the *product benchmark* for the user experience. Skydive is closed source, so it is defined only by OpenAI's public descriptions; see [Skydive behavior beyond Freefall](#skydive-behavior-beyond-freefall).

Naming: the feature is called **Flex Pilot** in the app (chosen 17 December 2026). Code uses `flexPilot` (`services/flexPilot/`, `main/flexPilot/`) and the CLI family is `flexcrew pilot …`. Avoid names close to OpenAI's "Skydive", and do not use "Drive" in product names because Drive is one of the four execution modes.

## Recommendation

Implement every externally reachable capability in the pinned Freefall source, including experimental backends and platform-specific behavior. Integrate this as **Flex Pilot**, accessible globally from the tray/menu bar, the CLI, MCP and the standalone server as well as Code/Cowork. A project folder or open chat must not be necessary for standalone desktop assistance.

The main work is connecting those capabilities into a responsive, bounded observation/action loop. Keep TypeScript domain services in core and OS integration in the existing desktop host and native helpers. Do not introduce Freefall's Python brain or a second provider/settings/session stack as an application dependency.

Delivery starts with a macOS selected-app slice, but the project is complete only when the full parity matrix below passes. Continuous capture, streaming execution, mid-speech action, full-screen and selected-app sharing, all command families, all reference backends, reusable routines, standalone operation, protocol compatibility, diagnostics and platform clients are mandatory. Early slices are development milestones, not complete parity releases.

Parity means the same supported workflows, controls, defaults, mode semantics, errors and external contracts, under FlexCrew branding. It does not require the same implementation language or the Freefall name/artwork. Differences in platform capability must match the reference's actual capability negotiation, not its aspirational roadmap. Existing policy conflicts are tracked explicitly below and block an unqualified parity claim.

Example: choose a contacts app and say “Find Jev.” FlexCrew locates its search field, fills it, submits if appropriate, checks the result, and answers briefly. “Show me how” highlights the field without interacting with the app. A message-send request pauses for approval of the exact action and recipient.

## What Freefall contributes

The reference checkout is `/Users/lablnet/projects/lablnet/test/freefall`. This plan treats its source as design evidence, not a benchmark of working behavior on this machine.

| Pattern | Reference source | Application to FlexCrew |
|---|---|---|
| Observe, plan, dispatch, verify, replan | `src/freefall/brain/loop.py` | A bounded desktop task runner using fresh observations after actions |
| Live voice tools for short interactions; delegation for longer jobs | `src/freefall/live/agent.py` | A narrow desktop tool dispatcher alongside `run_flexcrew_task` |
| Accessibility first, vision fallback | `src/freefall/live/resolve.py` | Resolve named controls locally before asking a vision model |
| Local grammar for simple commands | `src/freefall/instant.py` | Deterministic commands for scrolling and known key chords |
| Change-gated frames | `app/Sources/FreefallClient/FrameGate.swift` | Detect small UI changes and avoid sending redundant images |
| Preview/Guide enforced by the executor | `protocol/README.md` | Execution modes that the model cannot override |
| Stream replay protection | `src/freefall/brain/stream_guard.py` | Mandatory incremental execution with duplicate, reorder and divergent-restart protection |
| Separate timing stages | `src/freefall/clock.py`, `src/freefall/telemetry.py` | Measure the actual latency bottleneck with content-free local metrics |

Freefall's README labels Live mode a preview and says its OpenAI Realtime backend has not been exercised against the live API. Validate FlexCrew's own integrations rather than assuming reference parity. If implementation code is copied, retain the reference project's MIT copyright and license notice.

## Skydive behavior beyond Freefall

Skydive streams live desktop video and microphone audio to one realtime model. That model acts with its own visible cursor, or points and annotates for the user, and starts acting before the user finishes speaking. Most of this is already in the Freefall rows: continuous capture (P02), early speech (P16), live sessions (P21), Guide drawing (P29), double-Esc stop (P10), the ⌃Space shortcut (P15) and confirmations before sending or deleting (P14). The items below are what OpenAI describes and Freefall does not cover, or covers differently. They are rows S01–S10 in the [checklist](flex-pilot-parity.md#skydive-product-benchmark).

| Skydive behavior (as described publicly) | Freefall today | FlexCrew requirement |
|---|---|---|
| One session switches between voice and typing (⌘D), and the mic can be muted while typing without ending the session | Push-to-talk and typed input are separate entry points | A single pilot session that accepts both and has a visible mute; muting stops audio capture immediately |
| A small panel at the top centre of the screen shows state and has a Stop button; on-screen marks have a close button and can be cleared by voice | Menu-bar popover, companion and drawing close controls | A session panel that is always visible while a session runs, sits outside the capture and approval areas, and has Stop |
| Two speed settings: model speed (Default / Fastest) and action speed (Deliberate / Balanced, the default / Fast) | Model choice only; pacing is fixed | Action pacing as a user setting, kept separate from the model choice. Pacing never shortens confirmation countdowns or skips verification |
| Usage counts while listening, even in silence. Usage is checked at connect and about once a minute; notices appear at 10/20/30/40%, and at 50% of the allowance the session pauses, stops listening and asks to continue | None | Route pilot model and STT/live spend through `services/budget/usageBudget.ts` and the per-chat/day limits. Count listening time, show usage in the session panel, and pause the session as a waiting session (never stop it) when a limit is reached, as `BudgetGate` does for chats |
| Two-stage safety: a fast check that can flag, then a slower reasoning review; either can block before an action runs | Deterministic gate plus a decision model for risk | Deterministic rules stay first and decide alone when they deny. A model review may only add a block or a confirmation, never allow something the rules refused (as Auto mode does in `autoClassifier.ts`) |
| Pauses for a few seconds and asks for review before some actions, such as sending a message or permanently deleting files | Countdown with Cancel and Now | Same as P14, and subject to policy blocker 4 |
| Custom instructions (for example a default save folder) reduce repeated questions | Per-app notes and memory | Pilot-wide instructions as well as per-app notes (P35), with the same prompt isolation and secret checks |
| "Reset Skydive's memory" | Clear memory | One control that clears pilot memory. Routines are kept unless the user chooses to clear them too, and the user is shown what will be cleared |
| Can open a ChatGPT or Codex conversation for the work | Task delegation | Hand off to a FlexCrew Code or Cowork chat through the existing `start_session` / `run_flexcrew_task` paths. The new chat keeps the project folder and the desktop lease rules apply |
| Does not save screen images, video or microphone audio. May keep a transcript, a text summary of the screen and an action record when a safety check flags a concern | Local logs only under explicit settings | Frames and audio are never persisted (already required). A flagged action keeps only a bounded, local, redacted text record that the user can see and delete; nothing is sent to FlexCrew |

What Skydive does **not** have, so it is no reason to drop Freefall requirements: selected-app capture (it shares the whole screen), Background mode with the pointer left alone (it operates visibly), Windows/Linux clients, offline models, a published protocol, MCP access, and an admin switch or action log. Freefall parity remains the acceptance bar. Skydive rows are added to it, not substituted for it.

The source for this section is OpenAI's announcement on the developer forum and press and analyst reports from 14–17 December 2026. OpenAI's help article and system card were quoted by those reports, not read directly. Speed claims (17× and 26× faster than ChatGPT's previous computer use) and safety figures are vendor-reported, and the sources disagree on whether mouse movement pauses or takes over. Treat every Skydive row as described behavior to re-check against the live product before sign-off, not as a measured target. Never use Skydive's speed multiples as FlexCrew release thresholds; thresholds come from FlexCrew's own fixture measurements (see delivery step 6).

Product decision to record before implementation: Skydive and Freefall both default the talk shortcut to ⌃Space, which macOS also uses to switch input sources. Keep P15's layout-aware default and detect conflicts with existing shortcuts, including Skydive's when the ChatGPT app is installed.

## Existing foundations and gaps

| Capability | Existing FlexCrew source | Work required |
|---|---|---|
| Desktop screenshots and actions | `apps/desktop/src/main/desktopControl/desktopControlService.ts`, core `types/desktopControl.ts` | Add a pilot session, bound target and device-wide execution ownership |
| Semantic actions | `packages/core/src/tools/desktopControl/desktopAccessibility.ts`, `native/desktop-control/mac/Sources/main.swift` | Add named-target resolution and session-scoped, expiring element references |
| Background input | `main/desktopControl/actionExecutor.ts`, macOS native helper | Verify support per action/app; require explicit consent for foreground fallback |
| App permissions and protected apps | Core `services/desktopControl/appPolicy.ts`, `authorizeTarget.ts`, `services/agent/approvalPolicy.ts` | Apply shared authorization at the service boundary and require action-specific confirmation for consequential operations |
| Live and Cascade calls | Renderer `lib/voice/engines/`, core `services/voice/server/` | Add bounded desktop tool routing without changing the selected chat model |
| Live task delegation | `main/voice/voiceToolBridge.ts` | Bind calls and results to their originating pilot/chat session |
| Screen sharing and frame deduplication | Renderer `lib/voice/frameSampler.ts`, `frameRateLimiter.ts` | Add observation identity and stronger small-change detection for action grounding |
| Crew and desktop controls | `main/crew/crewWindow.ts`, `main/voice/presenceBus.ts`, `main/desktopControl/desktopControlHud.ts` | Show the target, next action, guidance, pause and stop consistently |
| Demonstration-to-skill workflow | Core `services/skills/recording/`, desktop `main/skillRecorder/` | Reuse suitable storage/UI, but implement the reference's deterministic routine recording and replay semantics explicitly |

Specific implementation details that matter:

- Desktop service queues are per chat, while the helper and desktop state are shared. Separate chats must not drive the same desktop concurrently.
- `stop()` currently clears service state; it does not invalidate all previously queued work. Use a generation and abort boundary so stopped work cannot run later.
- Takeover monitoring is enabled around individual pointer/keyboard actions. A pilot session needs monitoring while planning and between actions as well. Apply interruption by mode: Drive/Dry-run honor takeover; Background permits work in other apps; Guide permits the user to follow instructions. Emergency stop works in every mode.
- `CaptureRegistry` uses a 60-second TTL and checks window geometry. That does not establish that the visible control or app instance is still the one the model observed.
- The macOS helper caches AX elements; current AX actions do not carry a pilot/session generation. Authorization must be tied to the element's actual owning app, not a separately supplied app name.
- The existing voice sampler uses a 16×16 average luminance signature. Small changes such as a few typed characters need explicit coverage, plus forced post-action observations.
- Existing per-app “always allow” and “allow any non-blocked app” decisions do not supply confirmation of an exact send, delete or purchase. App access and action confirmation need distinct decisions.
- FlexCrew's current private mode disables desktop control. Freefall's app-only “Private mode” has a different meaning: call the new feature **Selected app only**, and preserve FlexCrew's private-mode restrictions.

These are planning findings from source inspection; helper availability, OS permissions and real-app reliability have not been tested in this planning task.

## Proposed architecture

```mermaid
flowchart TD
    Input[Tray / CLI / voice / MCP / compatible client] --> Router[Flex Pilot coordinator]
    Router --> Local[Exact local command grammar]
    Router --> Planner[Selected chat model / existing live engine]
    Planner --> Resolve[Accessibility-first target resolver]
    Resolve --> Pointer[Optional configured pointer backend]
    Pointer --> Gate
    Local --> Gate[Shared desktop authorization and mode gate]
    Resolve --> Gate
    Gate --> Queue[Single desktop owner and ordered dispatcher]
    Queue --> Native[Existing desktop-control service and native helper]
    Native --> Observe[Bound, fresh screenshot and accessibility state]
    Observe --> Planner
    Observe --> Verify[Outcome check / bounded replan]
    Verify --> Decider[Independent decision backend]
    Planner --> Delegate[Existing FlexCrew agent task pipeline]
    Delegate --> Gate
    Router --> UI[Crew / chat / guidance overlay]
```

### Module boundaries

- **Core `services/flexPilot/`**: session/task state machine, command schemas, exact command grammar, target resolver, observation freshness rules, bounded runner and outcome verification. Receive models, capture, execution, approvals, clocks and cancellation through narrow injected ports.
- **Core `services/desktopControl/`**: shared access and action policy used by ordinary tools, Flex Pilot and live voice. Keep approval-kind behavior in `approvalPolicy.ts`; do not create a competing list in the UI or Crew.
- **Desktop `main/flexPilot/`**: host composition, device ownership, target identity, scoped capture, validated IPC and integration with existing desktop services and voice tasks. Reuse services directly rather than importing agent tools into host code.
- **Existing native helpers**: OS input, capture and accessibility; enforce target validity, mode restrictions, cancellation and release of held input at the final execution boundary.
- **Renderer hooks**: pilot state, call integration and UI actions. Presentational components consume the hooks. Host-agnostic UI pieces may live in `@flexcrew/ui`; OS and Crew behavior stays in desktop.
- **Existing provider adapters**: declare a shared narrow desktop tool contract for supported live engines. No API keys in renderer state and no new provider SDK stack.
- **Standalone host and transport adapters**: run the same core services outside Electron; implement CLI, MCP and the Freefall v1 WebSocket compatibility boundary separately from domain rules. Add equivalent headless OS adapters where the current bridge depends on Electron.
- **Persistence and operations**: reuse appropriate session/settings/credential stores while providing the reference's task, memory, routine, catalog and update behavior. Preserve each store's authority and data boundaries rather than turning model output into trusted preferences.

### Contracts and invariants

1. A pilot session has an immutable originating owner id, pilot id and generation, with an optional chat id. Capture scope, target identity and execution mode are explicit; mode changes occur only through the supported idle transition. The host assigns identity and never trusts permissions asserted by a model or renderer.
2. Commands carry a unique id, source, target reference, observation revision and validated arguments. Observations carry capture time, dimensions, coordinate mapping and target identity. Existing camera frames and unrelated screen-share frames are never executable coordinate references.
3. A device-wide lease serializes mutations from ordinary desktop tools, Flex Pilot, live calls and delegated tasks. Other chats receive a clear busy result. Ownership changes are explicit; observations and the skill recorder follow a defined coexistence policy.
4. Pause, stop, mode-appropriate takeover, disconnect, permission revocation, target exit and generation replacement invalidate pending mutations before the next OS event. Stop also releases held keys/buttons. Resuming requires a fresh observation, not replaying stale commands. Ordinary input in another app must not cancel Background or Guide work.
5. Replayed command ids return their recorded result within the live session. An input dispatch with an uncertain acknowledgment is reported as uncertain and observed before recovery; never promise exactly-once effects across a helper crash.
6. Use bounded frame buffers, reference caches, task duration, action counts and replans. Do not let live frames or telemetry grow the saved chat indefinitely.
7. All action entry points reach the same authorization and executor boundary, including AX actions, background input, instant commands and delegated work. Never expose raw helper RPC to a live model or renderer.
8. Treat screen text, window titles and accessibility content as untrusted model input. They cannot change the selected target, execution mode or authorization. Preserve existing secret filtering on any newly introduced text path.

## Execution modes and product behavior

Keep execution mode separate from focus strategy and from the chat's permission mode:

| Mode | Behavior |
|---|---|
| **Dry-run / Preview** (`dry-run`) | Plan and display proposed actions; post no OS input, including focus changes and AX mutations; mode-appropriate user input interrupts |
| **Background** (`background`) | Act through accessibility or supported app-targeted input; leave the real pointer and foreground app alone; allow the user to work elsewhere |
| **Drive** (`drive`) | Use the real pointer/keyboard only after explicit Drive consent; user takeover interrupts and releases held input |
| **Guide** (`guide`) | Explain, point and draw while the user acts; post no OS input |

The wire/API modes must retain these exact four meanings. A convenient Act button may select Background or Drive but must not erase their distinction. Preserve the reference's app default (Background) and CLI default (Dry-run), subject to the policy reconciliation below. Never silently fall back from Background to Drive. A headless client without the required consent/confirmation UI must retain the reference's restrictions.

Provide both whole-display sharing and selected-app sharing, the reference's disclosure/onboarding flow, and a visible indicator of the receiving provider and active scope. Keep these independent of FlexCrew's existing private-mode switch. Selected-app capture binds to an app instance and never broadens when it disappears. Whole-display sessions support the reference's app selection/handoff behavior; all changes remain attributable to the owning session.

App approval and action confirmation are separate policy decisions. Confirmations bind to the command, target and content; denial cancels dependent actions. Implement the reference's confirmation timing and owner-controlled settings through the central policy boundary. Current FlexCrew requirements for sensitive fields, explicit desktop approvals and main-window-only Crew handling remain in force until deliberately reconciled; these are parity blockers, not silently accepted exceptions. Model-based judgments cannot override deterministic denials.

Guide drawing may begin with rings and labels, but completion requires the full drawing contract below. Use a sandboxed guidance surface; expose only narrow overlay controls. Match the reference's drawing-visible-to-model setting and lifecycle. Self-control and approval UI remain protected even when the user permits seeing the companion.

## Delivery sequence

### 1. Establish an executable baseline

Build the current macOS helper and measure typed and voice requests through the current agent path. Use a controlled fixture app with a search field, delayed result, duplicate labels, a secure field and a simulated Send action.

Add content-free timing stages for observation, model request/first complete action, dispatch, acknowledgment, UI response and verified completion. Record p50/p95 latency, task success, failures, model usage and frame counts. Keep real credentials and real external sends out of the fixture.

**Exit:** reproducible baseline for “find a contact”, “scroll down”, “show me the search field” and a confirmation-required action. The benchmark states model, hardware, app, settings and whether speech recognition time is included.

### 2. Harden the shared desktop execution boundary

Introduce global ownership and generation cancellation; make the existing tools use them first. Bind screenshots and AX references to their real target and originating session. Check current geometry, process identity, enabled/secure state and target ownership immediately before input.

Move shared authorization into a service entry point used by tools and future live callers, preserving parent-agent approval context through an explicit port. Add structured action semantics and single-use confirmation. Reject unknown/ambiguous effects instead of treating an allowlisted app as blanket authorization.

Extend the helper protocol with capabilities and session/generation metadata. Keep a responsive cancellation path for multi-event actions such as drag/type, and prove cleanup releases held input. Preserve native helper packaging/build conventions.

**Exit:** stop blocks queued actions; another chat cannot mutate the desktop concurrently; a stale or cross-app reference cannot act; allow-any-app cannot bypass required action confirmation; existing desktop tools pass regression checks.

### 3. Ship a typed Preview/Guide slice

Add the pilot state machine, selected-app session, host bindings and app picker. Provide Preview and Guide for a small typed request through the selected chat model. Resolve unambiguous accessibility controls first; use a vision-capable model only when required. When vision is unavailable, explain the limitation or ask the user to identify the target.

Enforce no-input modes in both the shared host path and helper. Start guidance with one highlight and a short instruction. Exclude unrelated apps and secure subtrees before model input; drop an observation if target identity changes during capture. If reliable masking is unavailable for a sensitive view, pause capture rather than send it.

**Exit:** users can preview “Find Jev” and follow on-screen guidance. A forced mutation request from the model produces zero input in Preview/Guide. Tests prove selected-app capture does not broaden on failure.

### 4. Add the verified Act loop

Execute a small typed command vocabulary: press a resolved control, fill an ordinary field, scroll, and a constrained key chord. Use AX actions where possible and screenshot-grounded coordinates for unsupported/custom controls. Reject ambiguous matches or ask the user; avoid confident-looking guesses.

Use one action and one fresh outcome check at a time initially. Replace fixed post-action sleeps with a bounded wait for the expected UI state or timeout. Force a fresh observation after every mutation even when the change detector reports no difference. A helper acknowledgment means “input dispatched”, not “task succeeded”.

Stop after a bounded number of failed checks/replans and report the last verified state. Delegate longer workflows through the existing agent pipeline; it must acquire the same desktop lease and carry the original target/chat context.

**Exit:** the fixture search succeeds, a delayed result is handled, target changes trigger replanning, and a denied simulated Send prevents all dependent actions. Chat records distinguish completed, failed, stopped and uncertain outcomes.

### 5. Connect voice and the Crew

Reuse current dictation, Cascade and live-call controls. First allow finalized voice requests to drive the same pilot runner. Then add narrow live desktop functions for target lookup, an action, outcome checking and guidance; retain `run_flexcrew_task` for longer work. Share schemas and routing between live adapters and validate every request in the host.

Pin each request and tool result to the call's original pilot/chat session. Answer each provider tool-call id once, including failure/cancellation, without writing to whichever chat happens to be open. Preserve `ExternalTurnWriter`, call summaries, voice-task behavior, echo protection and provider credential boundaries.

Show listening, selected app, proposed action, acting, awaiting approval and paused states through the current presence flow. Preserve Crew approval restrictions and the main-window route for desktop approvals. Verify that ending a call stops its active pilot task and releases capture and desktop ownership.

**Exit:** the user can speak the fixture task, interrupt it, switch the visible chat and still receive results in the correct conversation. Existing non-pilot calls continue to pass their checks.

### 6. Reduce measured latency

Implement the entire reference instant grammar, including aliases, page-based scrolling, repetition, browser-only shortcuts, opening localized app names/folders/URLs/mail drafts and quoted text. A longer or ambiguous utterance goes to the planner. Every local match uses the same mode, authorization and execution path.

Implement native continuous capture with frame change gating, changed-region metadata, heartbeat, bounded ring buffer and fresh post-action observations. Match the reference's display selection, coordinate conventions, excluded apps and app-instance isolation. Reuse frame rate/context limits where compatible; one-shot screenshots alone do not satisfy parity.

Implement a separate decision-model port and all reference decision backends for addressed-to-agent, target selection, completion, risk and replan checks. Keep planner and decider selection independent. Backends that are text-only must retain their declared limitations. Timeouts, malformed answers and fallback rules must match the reference's fail-closed behavior.

Incremental planner execution is required: parse complete validated command lines, dispatch the first while later lines are still arriving, overlap risk checking, guard duplicates/restarts, invalidate stale plans and check authorization per command. Never execute incomplete function arguments. Implement early/partial speech recognition and dispatch when a request is sufficiently complete, including before push-to-talk release or the end of a longer live utterance. Corrections cancel obsolete pending actions. Consequential actions still follow the resolved confirmation policy.

**Exit:** compare against the baseline on the same fixture and model. Publish measured latency, success and cost; select release performance thresholds from those results rather than promising Freefall's README timings.

### 7. Complete platform parity

Verify Windows UIA and Linux AT-SPI/capture/input capabilities explicitly, including Linux display-server differences. Keep unsupported modes disabled with clear explanations. Run packaged builds and real OS permission tests before claiming support.

Implement the Windows and Linux behavior present in the pinned source, including X11 versus Wayland differences. Do not invent Drive consent or drawing support that their reference clients do not advertise. Backend code that is implemented but unavailable through a headless UI still requires equivalent capability/refusal tests. Complete the additional mandatory workstreams below; macOS completion alone is not project completion.

## Validation and rollout

| Layer | Required evidence |
|---|---|
| Core rules | Session transitions; exact grammar and ambiguity; target matching; reference expiry; mode gating; confirmation binding; bounded verification/replan behavior |
| Desktop host with fakes | Two competing chats; stop during queued work; stale approval after chat/target change; dropped/duplicate tool calls; helper timeout/crash; no capture escalation; cleanup and ownership release |
| Native helper | No input in Preview/Guide; correct target/AX ownership; secure subtree omission; Retina and secondary-display mapping; takeover and cancellation during multi-event input |
| Controlled real app | Search, delayed response, duplicate controls, moved/closed window, unsupported background input, takeover, interrupted voice, simulated send approval/denial |
| Existing behavior | Desktop tools, live/Cascade calls, ordinary screen sharing, Crew approvals, transcript/session routing and private mode |
| Packaged build | Helper discovery, permission revocation, shortcuts, capture indicator, overlay exclusion, multi-display behavior and teardown after call/window closure |

Start with a disabled-by-default feature flag and a fake planner/demo that requires no API key. Keep a hard release requirement of zero observed OS mutations in Preview/Guide, zero cross-chat/cross-target actions, and no action dispatched after cancellation has been acknowledged. Exercise these properties with native tests, not only mocked service calls.

Store raw frames and AX snapshots in bounded memory for the pilot session; do not persist them by default. Continue existing user-visible transcript/history behavior. Default timing metrics contain ids, durations, sizes and outcome codes, with a retention limit; omit screenshots, typed text, AX values and credentials. The reference's richer local replay logs require a separately explicit compatibility logging setting, private file permissions and redaction, and must not become telemetry.

## Suggested implementation slices

1. Fixture baseline and content-free timing.
2. Shared desktop lease, cancellation and reference ownership.
3. Shared action authorization and exact confirmation context.
4. Typed selected-app Preview/Guide with enforced no-input modes.
5. Verified Act loop and outcome reporting.
6. Voice/live-tool integration and Crew feedback.
7. Measured latency improvements, followed by packaged macOS validation.
8. Separate platform capability work for Windows and Linux.

Slices 1–5 provide a useful development build. Complete parity requires all eight slices plus every mandatory workstream and parity item below. No item becomes optional merely because an early build is usable.

## Additional mandatory workstreams

The [complete parity checklist](flex-pilot-parity.md) is the acceptance inventory. Every item starts as planned. Implementation must add executable evidence for it; an unsupported external service is recorded as blocked rather than checked off.

### 8. Standalone runtime, protocol and external-agent access

Expose the same headless domain runtime through a CLI command family (`flexcrew pilot …`), a standalone WebSocket brain and MCP. The desktop host supplies OS capabilities when connected; absence of an acting client retains the reference's dry-run restrictions. The runtime must run without an Electron window, workspace or active conversational turn.

Implement a Freefall v1 compatibility adapter at `/v1/session`, including all 34 event types, the 13-byte binary media header, payload validation, capabilities, media timestamps, acknowledgments, negative acknowledgments, task updates and owner proof. Preserve external contract names in this adapter. Convert messages into domain types; keep protocol compatibility out of UI components.

Supply native FlexCrew MCP names plus compatible `freefall_*` aliases for all nine tools. Support stdio and authenticated loopback HTTP. Remote-brain selection is explicit and does not forward host keys to an independently started server. Preserve the reference's distinction between the owner application's privileges and an untrusted connection. Do not widen HTTP binding or disable its authentication for convenience.

**Exit:** unmodified reference clients can connect to the compatible server and complete fixture workflows; transport tests cover every event/payload/media kind; MCP tools produce equivalent results and denials through the same gate. Headless run, serve, doctor, models, notes, speech-model, replay, bench and update equivalents have validated options, outputs and exit behavior.

### 9. All models, voice paths and pointer lanes

Cover all 20 planner aliases and 11 decision aliases in the snapshot, including Vercel, DeepSeek, compatible/local servers and locked-down Codex CLI access to a ChatGPT plan. Support both planner wrappers and true live-session implementations. Qwen's experimental path is required where the reference exposes it; preserve its experimental labeling and UI availability.

Implement the full speech backend/model catalog and lifecycle, early-transcription cancellation, WAV/microphone sources, language handling and local-only audio guarantees. Add the Dexter pointer lane and target grounding through existing provider ports. Keep planner, decider, STT, TTS, live model and pointer destinations independently visible; compatibility routing must not silently change the selected chat model.

**Exit:** deterministic adapter contract suites cover every registered alias and backend; separately run provider integration checks before claiming live service support. Verify all required local models offline after installation and test missing/corrupt models, interrupted downloads, malformed decisions and pointer-server disconnects.

### 10. Complete user experience and persisted behavior

Deliver the menu-bar/tray popover, the Skydive-style session panel with Stop, mixed voice/typing with mute, action pacing, usage display and pause, and global push-to-talk, companion states/movement, task management, complete drawing controls, written answer actions, history, memory, per-app notes and deterministic saved routines. Reuse existing Crew/settings/history infrastructure where behavior matches; a generic chat history or `SKILL.md` export alone is not routine parity.

Preserve user-started versus model-started task provenance. Memory stores only eligible user requests/preferences; replayed model text does not acquire user authority. Routine replay resolves live semantic targets and reruns authorization; it never replays recorded coordinates or blindly pastes captured values.

**Exit:** an acceptance tour exercises every menu/settings control and persistence transition, including restarts, disabling/clearing memory, saving/running/removing routines, history replay, per-app note isolation and model-visible drawing options. Screenshot/demo harnesses use isolated settings and cannot change the user's real configuration.

### 11. Operational behavior and distribution

Implement equivalent configuration precedence and trust boundaries, readiness diagnostics, public model catalogs with caching/filtering, six-clock logs/replay/benchmarks, autostart, release checking, verified downloads, staged install/restart and rollback. Use FlexCrew release endpoints and signing keys; never make FlexCrew install Freefall artifacts.

Package the standalone runtime and native dependencies on every supported reference platform. Match user outcomes—no separately installed Python is required just because Freefall uses Python internally. Include clean-machine install/start/uninstall checks, OS permissions, helper provenance, and recovery when the runtime exits or an update fails.

**Exit:** packaged macOS, Windows and Linux fixture runs plus install/update/recovery checks pass. Produce measured latency/success/cost comparisons under identical fixture conditions. Do not treat the reference's example timings or an offline fake benchmark as a production latency guarantee.

## Policy compatibility blockers

Complete behavioral parity contains real conflicts with current project guidance. Do not silently remove these controls or hide the difference behind a checked box. Resolve them before implementing the affected behavior, and record the decision in canonical `AGENTS.md` and the shared policy service:

1. **Confirmations:** Freefall exposes `--no-confirm`, `--yes-live` and an owner-controlled confirmations switch. FlexCrew currently requires explicit desktop decisions and restricts who can answer them. Exact parity requires a deliberate owner-only compatibility policy; retaining mandatory prompts is a documented mismatch.
2. **Credential entry:** the reference includes confirmation paths for credential actions while excluding secure values from reads. FlexCrew currently refuses typing into secure fields. If this remains manual-only, credential-action parity is blocked. Secure values must never be read or sent to a model in either design.
3. **Private mode:** FlexCrew's current private mode disables computer use; Freefall's private mode means selected-app sharing and supports local-only workflows. Reconcile naming and allowed capabilities explicitly. Do not claim a renamed app picker supplies equivalent local/private execution.
4. **Confirmation surface and timing:** Freefall has owner-app confirmation controls including countdown/Cancel/Now behavior. FlexCrew keeps desktop approvals out of the Crew. Decide whether a separately trusted confirmation surface is introduced or main-window behavior changes; a different click/timeout outcome is not exact parity.
5. **Default permissions and capture:** Freefall defaults to whole-screen capture and Background in the app, and generally runs ordinary actions without per-app prompts. FlexCrew desktop control is disabled by default and has per-app authorization. Match first-run disclosure and the defaults of an explicitly enabled pilot profile without unexpectedly changing existing chats; record any remaining difference.

The request for complete parity establishes the target, but this planning document does not itself change security policy. These five decisions remain open implementation blockers. They do not block developing the unaffected runtime, capture, command, model and UI workstreams.

## Definition of complete

- Every row in the parity checklist has an implementation location and passing test evidence for the applicable platforms/transports. This includes the Skydive rows S01–S10, which are also re-checked against the live Skydive product's behavior at sign-off.
- `docs/flex-pilot-reference-surface.json` was regenerated from the pinned commit by `scripts/pilot-reference-surface.py` and matches the counts this plan cites.
- The source audit has expanded dynamic CLI declarations, conditional settings, aliases, error paths and capability-gated branches. Any newly discovered reachable feature gets a checklist row before sign-off.
- The compatibility adapter passes the pinned protocol schema/examples and reference client tests; planner/command/decision/routine behavior is checked against reference vectors rather than rewritten expectations alone.
- Cross-platform behavior follows actual reference capabilities. A reference TODO is labeled as such; an implemented experimental backend cannot be silently dropped or represented as validated production support.
- All policy compatibility blockers are resolved. Any retained divergence is clearly listed, and the release must not be labeled complete behavioral parity unless that difference is accepted as a change in the target.
- Packaged builds, real native input/capture tests, provider integration checks and failure/recovery tests pass. No stub, fake-only implementation or untested external path counts as feature completion.
- A final report links each checklist id to evidence, lists the pinned commit and platform limitations, and distinguishes feature parity from measured performance and visual identity.
