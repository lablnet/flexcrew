import type { PilotHostEvent, PilotStartResult, PilotView } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import type { PilotMode } from '@flexcrew/core/services/flexPilot/modes.js';
import type { PilotRunRecord } from '@flexcrew/core/services/flexPilot/history/runHistory.js';
import type { PilotRoutine, RoutinesChange } from '@flexcrew/core/services/flexPilot/routines/pilotRoutines.js';
import type { BookChange, BookTask } from '@flexcrew/core/services/flexPilot/tasks/taskBook.js';
import type { PilotReadiness } from '@flexcrew/core/services/flexPilot/session/readiness.js';
import type { SynthesizeSpeechInput, SynthesizeSpeechOutput, TranscribeAudioInput, TranscribeAudioOutput } from './voice.js';

/** Why the bar was opened: the app it is aimed at (null: the whole screen) and whether to listen. */
export interface FlexPilotSummon {
  app: string | null;
  listen: boolean;
}

/** How an AI agent is set up to use Flex Pilot over MCP, as Settings shows it. */
export interface FlexPilotMcpInfo {
  /** "Let other programs use Flex Pilot" is on in the saved settings. */
  allowed: boolean;
  /** The app is listening for them now. */
  listening: boolean;
  /** The line that adds the server to Claude Code, and the entry for other MCP clients. */
  claudeCode: string;
  json: string;
  /** The command uses the `flexcrew` command line, which must be installed (this app does not ship it). */
  needsCli: boolean;
}

/** What Flex Pilot has spent, in estimated dollars, as the bar shows it. */
export interface FlexPilotUsage {
  /** Today's total for all of FlexCrew, which today's limit applies to. */
  todayUsd: number;
  dailyLimitUsd: number | null;
  /** What the last finished task cost. */
  lastTask: { id: string; usd: number } | null;
}

/** What the bar asks the app window to do for it (`flex-pilot:to-window`). */
export type FlexPilotWindowRequest = { action: 'open-settings' } | { action: 'continue-in-chat'; prompt: string };

/**
 * The Flex Pilot bar's whole surface (`preload/flexPilotBar.ts`): its own run, its voice, and a few
 * requests to the app window. Every channel is in `FLEX_PILOT_BAR_ALLOWED_CHANNELS`, and the host
 * checks every argument again.
 */
export interface FlexPilotBarApi {
  state: () => Promise<PilotView | null>;
  /** `spoken`: the user said the task; it is checked as meant for Flex Pilot before it starts. */
  start: (request: { task: string; mode: PilotMode; app: string | null; driveConsent?: boolean; spoken?: boolean }) => Promise<PilotStartResult>;
  stop: () => Promise<void>;
  /** `early`: a yes the moment the question appeared, ignored; the question stays open. */
  answer: (id: string, approved: boolean) => Promise<'accepted' | 'early' | 'stale' | 'unknown' | 'invalid'>;
  /** The pointer or focus is on question `id` (true) or left it (false): its countdown stands still meanwhile. */
  hold: (id: string, holding: boolean) => Promise<void>;
  steer: (id: string, text: string) => Promise<{ ok: true } | { ok: false; reason: string }>;
  readiness: () => Promise<PilotReadiness>;
  history: () => Promise<PilotRunRecord[]>;
  clearHistory: () => Promise<void>;
  replay: (id: string) => Promise<PilotStartResult>;
  usage: () => Promise<FlexPilotUsage>;
  /** Tasks waiting after the one running: the user's queued ones and the planner's suggestions. */
  tasks: () => Promise<readonly BookTask[]>;
  /** Queue a task (it starts at once when nothing runs). */
  queueTask: (request: { task: string; mode: PilotMode; app: string | null }) => Promise<PilotStartResult | BookChange>;
  /** Start waiting task `id` now, with the bar's mode, app and consent. */
  startTask: (id: number, request: { mode: PilotMode; app: string | null; driveConsent?: boolean }) => Promise<PilotStartResult>;
  removeTask: (id: number) => Promise<BookChange>;
  /** What the first-run introduction needs to say. */
  welcomeFacts: () => Promise<{ platform: string; memoryOn: boolean }>;
  /** Open the place a readiness problem is fixed (an OS privacy page or Flex Pilot's Settings). */
  openFix: (target: string) => Promise<boolean>;
  /** Saved routines; a routine runs by starting the task `run <name>`. */
  routines: () => Promise<PilotRoutine[]>;
  /** Save what finished run `id` did; the host uses its own record of the steps, never the window's. */
  saveRoutine: (id: string, name: string) => Promise<RoutinesChange>;
  removeRoutine: (name: string) => Promise<RoutinesChange>;
  renameRoutine: (name: string, newName: string) => Promise<RoutinesChange>;
  onEvent: (cb: (event: PilotHostEvent) => void) => () => void;
  onSummon: (cb: (summon: FlexPilotSummon) => void) => () => void;
  /** Close the bar (Esc, or after starting a task that takes the pointer). */
  hide: () => Promise<void>;
  /** The bar's content height, so the window fits it. */
  /** `pixelRatio`: the page's device pixel ratio when it measured `height` (zoom times the display's scale). */
  resize: (height: number, pixelRatio?: number) => Promise<void>;
  /** Put an answer on the clipboard; false when the text was refused. */
  copy: (text: string) => Promise<boolean>;
  openSettings: () => Promise<void>;
  /** A new chat with `prompt` in its box, not sent. */
  continueInChat: (prompt: string) => Promise<void>;
  transcribeAudio: (input: TranscribeAudioInput) => Promise<TranscribeAudioOutput>;
  synthesizeSpeech: (input: SynthesizeSpeechInput) => Promise<SynthesizeSpeechOutput>;
}
