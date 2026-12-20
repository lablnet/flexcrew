/** The real Flex Pilot host: the desktop-control service, Flex Pilot's own model, the bar. */

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { app, clipboard, globalShortcut, nativeImage, shell } from 'electron';
import { PilotController, type PilotHostEvent } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { PILOT_USAGE_KEY } from '@flexcrew/core/services/flexPilot/product.js';
import { sessionUsageUsd, todayUsage } from '../agentHost/sessionRuntimes.js';
import { RunHistoryFile } from '@flexcrew/core/services/flexPilot/desktop/runHistoryFile.js';
import { PilotNotesFile } from '@flexcrew/core/services/flexPilot/desktop/pilotNotesFile.js';
import { guidanceFor } from '@flexcrew/core/services/flexPilot/notes/pilotNotes.js';
import { PilotMemoryFile } from '@flexcrew/core/services/flexPilot/desktop/pilotMemoryFile.js';
import { PilotRoutinesFile } from '@flexcrew/core/services/flexPilot/desktop/pilotRoutinesFile.js';
import { RemotePilotServer } from '@flexcrew/core/services/flexPilot/remote/remoteServer.js';
import { mcpSetup } from '@flexcrew/core/services/flexPilot/remote/mcpSetup.js';
import { localQuoteShell } from '@flexcrew/core/utils/shellQuote.js';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlaggedStepsFile } from '@flexcrew/core/services/flexPilot/desktop/flaggedStepsFile.js';
import type { PilotRoutinePlan } from '@flexcrew/core/services/flexPilot/routines/pilotRoutines.js';
import { memoryContext } from '@flexcrew/core/services/flexPilot/memory/pilotMemory.js';
import { spokenRequestProblem } from '@flexcrew/core/services/flexPilot/session/spokenRequest.js';
import { isFixTarget, MAC_PRIVACY_PAGES } from '@flexcrew/core/services/flexPilot/session/welcome.js';
import { StructuredDecider } from '@flexcrew/core/services/flexPilot/decide/structuredDecider.js';
import { lumaGrid, type LumaGrid } from '@flexcrew/core/services/desktopControl/frameChange.js';
import type { DesktopCaptureResult } from '@flexcrew/core/types/desktopControl.js';
import { RunRecorder } from '@flexcrew/core/services/flexPilot/history/runHistory.js';
import { pilotChecker, pilotPlannerModel } from './pilotModels.js';
import type { PilotReadinessInput } from '@flexcrew/core/services/flexPilot/session/readiness.js';
import { desktopControlService } from '../desktopControl/desktopControlService.js';
import { desktopSettings } from '../settings/settingsService.js';
import { focusPrimaryWindow, sendToPrimaryWindow } from '../windowRegistry.js';
import { createFlexPilotHost } from './flexPilotHost.js';
import { createFlexPilotSummon, readSummon } from './flexPilotSummon.js';
import { FlexPilotBar } from './flexPilotBar.js';
import type { Rect } from './flexPilotBarLayout.js';
import type { FlexPilotMcpInfo, FlexPilotWindowRequest } from '../../shared/types/flexPilotBar.js';
import { createShortcutBinding } from '../shortcuts/shortcutBinding.js';
import { createPilotClipboard, createPilotOpener, type PilotOsDeps } from './pilotOsHost.js';
import { PilotOverlayWindow } from './pilotOverlayWindow.js';
import { voicePresenceBus } from '../voice/presenceBus.js';
import {
  EMPTY_PILOT_PRESENCE,
  pilotPresence,
  reducePilotPresence,
  type PilotPresence,
} from '@flexcrew/core/services/flexPilot/session/pilotPresence.js';

export const FLEX_PILOT_EVENT_CHANNEL = 'flex-pilot:event';

function platform(): 'darwin' | 'win32' | 'linux' {
  return process.platform === 'win32' ? 'win32' : process.platform === 'linux' ? 'linux' : 'darwin';
}

/** Electron and Node behind `open` and `copy`. */
const osDeps: PilotOsDeps = {
  platform: process.platform,
  openExternal: (url) => shell.openExternal(url),
  openPath: (path) => shell.openPath(path),
  folderPath: (folder) => app.getPath(folder),
  // No shell, a fixed program, a bare environment (never the app's own) and a time limit.
  run: (file, args) =>
    new Promise((resolve, reject) => {
      execFile(file, [...args], { env: { PATH: '/usr/bin:/bin' }, timeout: 15_000 }, (error, _stdout, stderr) => {
        if (error) reject(new Error(stderr.toString().trim() || error.message));
        else resolve();
      });
    }),
  writeImage: (dataUrl, region) => {
    const picture = nativeImage.createFromDataURL(dataUrl);
    if (picture.isEmpty()) throw new Error('the screenshot could not be read');
    clipboard.writeImage(picture.crop({ x: region.x, y: region.y, width: region.w, height: region.h }));
  },
};

/** A screenshot's brightness grid, decoded here (Electron's bitmaps are BGRA); null when it cannot be read. */
function frameSignature(capture: DesktopCaptureResult): LumaGrid | null {
  const picture = nativeImage.createFromDataURL(capture.dataUrl);
  if (picture.isEmpty()) return null;
  const { width, height } = picture.getSize();
  return lumaGrid(picture.toBitmap(), width, height, 'bgra');
}

/** Past runs: text only (task, lines, outcome), in a private file. */
const runHistory = new RunHistoryFile();
const recorder = new RunRecorder();
/** The user's instructions and app notes, read fresh when each run starts. */
const pilotNotes = new PilotNotesFile();
/** What Flex Pilot remembers of the user's recent tasks, while memory is on in Settings. */
const pilotMemory = new PilotMemoryFile();
const memoryOn = (): boolean => desktopSettings.store.read().preferences.flexPilotMemory === true;
/** What each run cost: Flex Pilot's own total when it started, and the last finished run's share. */
let runStart: { id: string; usd: number } | null = null;
let lastTask: { id: string; usd: number } | null = null;
function noteUsage(event: PilotHostEvent): void {
  if (event.type === 'state' && runStart?.id !== event.view.id) runStart = { id: event.view.id, usd: sessionUsageUsd(PILOT_USAGE_KEY) };
  if (event.type === 'finished' && runStart?.id === event.id) lastTask = { id: event.id, usd: Math.max(0, sessionUsageUsd(PILOT_USAGE_KEY) - runStart.usd) };
}

/** The local record of steps the safety rules flagged: text only, redacted, bounded. */
const flaggedSteps = new FlaggedStepsFile();

/** Saved routines, and the routine the last finished run offered (only it can be saved). */
const pilotRoutines = new PilotRoutinesFile();
let offered: { id: string; plan: PilotRoutinePlan } | null = null;

/** The run as the Crew last heard of it. */
let presence = EMPTY_PILOT_PRESENCE;
/** Who follows the run's status besides the Crew (the menu-bar icon). */
const presenceWatchers = new Set<(now: PilotPresence | null) => void>();

/** Follow the status of the run going on now; called at once with the current one. */
export function watchFlexPilotPresence(watcher: (now: PilotPresence | null) => void): () => void {
  presenceWatchers.add(watcher);
  watcher(pilotPresence(presence));
  return () => presenceWatchers.delete(watcher);
}

/** The Flex Pilot bar: where tasks are given, watched and answered. */
export const flexPilotBar = new FlexPilotBar({ waiting: () => pilotPresence(presence)?.waiting === true });

/** The see-through window for drawings and Guide's pointers. */
export const pilotOverlay = new PilotOverlayWindow();

const controller = new PilotController({
  bridge: desktopControlService,
  platform: platform(),
  planner: pilotPlannerModel,
  checker: pilotChecker,
  frameSignature,
  countdownSeconds: () => desktopSettings.store.read().preferences.flexPilotCountdown,
  // `store.read()` avoids `snapshot()`, which also decrypts every provider credential.
  allowAnyApp: () => desktopSettings.store.read().preferences.desktopControlAllowAnyApp === true,
  emit: (event) => {
    flexPilotBar.send(FLEX_PILOT_EVENT_CHANNEL, event);
    presence = reducePilotPresence(presence, event);
    const now = pilotPresence(presence);
    voicePresenceBus.setFlexPilot(now);
    for (const watcher of presenceWatchers) watcher(now);
    flexPilotBar.setProtected(now !== null);
    // A question is answered in the bar: it opens wherever the user is.
    if (event.type === 'confirm') void flexPilotBar.show();
    noteUsage(event);
    // Listed before the bar hears of it, so the bar's refresh finds it.
    if (event.type === 'task-suggested') flexPilot.taskSuggested(event.text);
    if (event.type === 'finished') offered = event.routine ? { id: event.id, plan: event.routine } : null;
    const record = recorder.feed(event);
    if (record) {
      try {
        runHistory.add(record);
      } catch {
        // A history that cannot be written must not get in the way of the run.
      }
    }
  },
  newId: randomUUID,
  guidance: (target) => {
    try {
      const guidance = guidanceFor(pilotNotes.read(), target);
      return memoryOn() ? { ...guidance, memory: memoryContext(pilotMemory.read()) } : guidance;
    } catch {
      return {};
    }
  },
  flagged: (step) => {
    try {
      flaggedSteps.add(step);
    } catch {
      // A record that cannot be written must not get in the way of the run.
    }
  },
  opener: createPilotOpener(osDeps),
  clipboard: createPilotClipboard(osDeps),
  overlay: pilotOverlay,
});

// The emergency shortcut, taking over the mouse or keyboard, or a password field pauses the
// desktop service's control; for a Flex Pilot run that ends the run, so it never takes it back.
desktopControlService.subscribe((state) => void controller.desktopStateChanged(state));

/** The facts Flex Pilot's readiness is decided from; a helper that cannot answer counts as missing. */
async function probeReadiness(): Promise<PilotReadinessInput> {
  const privateMode = desktopSettings.store.read().preferences.privateMode === true;
  const helper = await desktopControlService.isAvailable().catch(() => false);
  const permissions = helper ? await desktopControlService.getPermissions().catch(() => null) : null;
  let model: PilotReadinessInput['model'] = null;
  try {
    const planner = pilotPlannerModel();
    model = planner ? { name: planner.name, vision: planner.vision } : null;
  } catch {
    model = null;
  }
  return { platform: platform(), privateMode, helper: helper && !privateMode, permissions, model };
}

export const flexPilot = createFlexPilotHost(controller, {
  history: runHistory,
  notes: pilotNotes,
  memory: pilotMemory,
  memoryOn,
  flagged: flaggedSteps,
  usage: () => ({ todayUsd: todayUsage().usd, dailyLimitUsd: desktopSettings.store.read().preferences.dailyCostLimitUsd ?? null, lastTask }),
  routines: pilotRoutines,
  candidate: (id) => (offered?.id === id ? offered.plan : null),
  probe: probeReadiness,
  pace: () => desktopSettings.store.read().preferences.flexPilotPace,
  // A text question to Flex Pilot's own model; without a model the run is refused anyway.
  spokenProblem: async (text) => {
    const model = pilotChecker();
    return model ? spokenRequestProblem(new StructuredDecider(model), text) : null;
  },
});

/** Reading the app in front, for a bar opened from another app. */
const summonDeps = { focusedApp: () => desktopControlService.focusedApp(), ownNames: [app.getName(), 'FlexCrew', 'Electron'] };

/** The menu-bar icon was clicked: the bar opens under it, aimed at the app in front, or closes. */
export function toggleFlexPilotBar(anchor: Rect | null): Promise<void> {
  return flexPilotBar.toggle(anchor, () => readSummon(summonDeps, false));
}

/** Open the bar from inside FlexCrew (the palette, the Crew): it works on the whole screen. */
export function showFlexPilotBar(options: { aimAtScreen?: boolean } = {}): Promise<void> {
  return flexPilotBar.show(options.aimAtScreen ? { summon: { app: null, listen: false } } : {});
}

/** What the bar's first-run introduction needs to say. */
export function flexPilotWelcomeFacts(): { platform: string; memoryOn: boolean } {
  return { platform: process.platform, memoryOn: memoryOn() };
}

/** Open the macOS privacy page for a permission Flex Pilot needs; only the fixed pages, only on macOS. */
export function openFlexPilotPrivacyPage(target: unknown): boolean {
  if (process.platform !== 'darwin' || !isFixTarget(target) || target === 'flex-pilot-settings') return false;
  void shell.openExternal(MAC_PRIVACY_PAGES[target]);
  return true;
}

/** Longest text the bar may put on the clipboard. */
const MAX_COPY_CHARS = 20_000;

/** Copy text the user chose in the bar (an answer): plain text only, bounded. */
export function copyForFlexPilotBar(text: unknown): boolean {
  if (typeof text !== 'string' || !text.trim() || text.length > MAX_COPY_CHARS) return false;
  clipboard.writeText(text);
  return true;
}

/** Something the bar asks of the app window; the window is brought forward (or made) first. */
export function sendToAppWindow(request: FlexPilotWindowRequest): void {
  focusPrimaryWindow();
  sendToPrimaryWindow('flex-pilot:to-window', request);
}

/** The Flex Pilot shortcut from Settings: opens Flex Pilot aimed at the app in front. */
export const flexPilotShortcut = createShortcutBinding(
  globalShortcut,
  createFlexPilotSummon({ ...summonDeps, open: (summon) => flexPilotBar.show({ summon }) }),
);

/** The local connection for the command line and AI agents; open only while Settings allows it. */
const remoteServer = new RemotePilotServer(flexPilot.remote);

/** Open or close the local connection to match Settings (at startup and after preferences are saved). */
export async function syncFlexPilotRemote(): Promise<void> {
  try {
    if (desktopSettings.store.read().preferences.flexPilotRemote === true) await remoteServer.start();
    else await remoteServer.stop();
  } catch (error) {
    console.error('The Flex Pilot connection for other programs could not be opened:', error);
  }
}

/**
 * How an agent or a terminal starts the `flexcrew pilot` that ships in this app: this app's own
 * binary, run as Node (`ELECTRON_RUN_AS_NODE=1`), with the bundled entry. In an installed app the
 * entry is read from inside the asar, which Electron run as Node can do, and where the app's
 * package.json marks it as an ES module. A FlexCrew home set for this app is passed on, so the
 * command finds this app's connection.
 */
export function flexPilotMcpInfo(): FlexPilotMcpInfo {
  const entry = app.isPackaged
    ? path.join(process.resourcesPath, 'app.asar', 'out', 'main', 'pilotCli.js')
    : path.join(path.dirname(fileURLToPath(import.meta.url)), 'pilotCli.js');
  const home = process.env.FLEXCREW_HOME?.trim();
  const launch = { command: process.execPath, args: [entry], env: { ELECTRON_RUN_AS_NODE: '1', ...(home ? { FLEXCREW_HOME: home } : {}) } };
  return {
    allowed: desktopSettings.store.read().preferences.flexPilotRemote === true,
    listening: remoteServer.listening,
    ...mcpSetup(launch, localQuoteShell()),
  };
}

/** Close the local connection (quit). */
export function closeFlexPilotRemote(): Promise<void> {
  return remoteServer.stop();
}

/** Apply the shortcut from Settings (at startup and after preferences are saved). */
export function syncFlexPilotShortcut(): void {
  try {
    flexPilotShortcut.sync(desktopSettings.store.read().preferences.flexPilotShortcut);
  } catch (error) {
    console.error('The Flex Pilot shortcut could not be set:', error);
  }
}
