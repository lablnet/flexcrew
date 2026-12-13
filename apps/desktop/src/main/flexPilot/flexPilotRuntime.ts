/** The real Flex Pilot host: the desktop-control service, the open chat's model, the app window. */

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { app, clipboard, globalShortcut, nativeImage, shell } from 'electron';
import { PilotController } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { RunHistoryFile } from '@flexcrew/core/services/flexPilot/desktop/runHistoryFile.js';
import { PilotNotesFile } from '@flexcrew/core/services/flexPilot/desktop/pilotNotesFile.js';
import { guidanceFor } from '@flexcrew/core/services/flexPilot/notes/pilotNotes.js';
import { RunRecorder } from '@flexcrew/core/services/flexPilot/history/runHistory.js';
import { openChatPilotModel } from '../agentHost.js';
import type { PilotReadinessInput } from '@flexcrew/core/services/flexPilot/session/readiness.js';
import { desktopControlService } from '../desktopControl/desktopControlService.js';
import { desktopSettings } from '../settings/settingsService.js';
import { focusPrimaryWindow, sendToPrimaryWindow } from '../windowRegistry.js';
import { createFlexPilotHost } from './flexPilotHost.js';
import { createFlexPilotSummon, FLEX_PILOT_SUMMON_CHANNEL } from './flexPilotSummon.js';
import { createShortcutBinding } from '../shortcuts/shortcutBinding.js';
import { createPilotClipboard, createPilotOpener, type PilotOsDeps } from './pilotOsHost.js';
import { PilotOverlayWindow } from './pilotOverlayWindow.js';
import { voicePresenceBus } from '../voice/presenceBus.js';
import {
  EMPTY_PILOT_PRESENCE,
  pilotPresence,
  reducePilotPresence,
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

/** Past runs: text only (task, lines, outcome), in a private file. */
const runHistory = new RunHistoryFile();
const recorder = new RunRecorder();
/** The user's instructions and app notes, read fresh when each run starts. */
const pilotNotes = new PilotNotesFile();

/** The run as the Crew last heard of it. */
let presence = EMPTY_PILOT_PRESENCE;

/** The see-through window for drawings and Guide's pointers. */
export const pilotOverlay = new PilotOverlayWindow();

const controller = new PilotController({
  bridge: desktopControlService,
  platform: platform(),
  planner: openChatPilotModel,
  // `store.read()` avoids `snapshot()`, which also decrypts every provider credential.
  allowAnyApp: () => desktopSettings.store.read().preferences.desktopControlAllowAnyApp === true,
  emit: (event) => {
    sendToPrimaryWindow(FLEX_PILOT_EVENT_CHANNEL, event);
    presence = reducePilotPresence(presence, event);
    voicePresenceBus.setFlexPilot(pilotPresence(presence));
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
      return guidanceFor(pilotNotes.read(), target);
    } catch {
      return {};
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
    const planner = openChatPilotModel();
    model = planner ? { name: planner.name, vision: planner.vision } : null;
  } catch {
    model = null;
  }
  return { platform: platform(), privateMode, helper: helper && !privateMode, permissions, model };
}

export const flexPilot = createFlexPilotHost(controller, { history: runHistory, notes: pilotNotes, probe: probeReadiness });

/** The Flex Pilot shortcut from Settings: opens Flex Pilot aimed at the app in front. */
export const flexPilotShortcut = createShortcutBinding(
  globalShortcut,
  createFlexPilotSummon({
    focusedApp: () => desktopControlService.focusedApp(),
    ownNames: [app.getName(), 'FlexCrew', 'Electron'],
    showWindow: () => void focusPrimaryWindow(),
    send: (payload) => sendToPrimaryWindow(FLEX_PILOT_SUMMON_CHANNEL, payload),
  }),
);

/** Apply the shortcut from Settings (at startup and after preferences are saved). */
export function syncFlexPilotShortcut(): void {
  try {
    flexPilotShortcut.sync(desktopSettings.store.read().preferences.flexPilotShortcut);
  } catch (error) {
    console.error('The Flex Pilot shortcut could not be set:', error);
  }
}
