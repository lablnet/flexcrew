/** The real Flex Pilot host: the desktop-control service, the open chat's model, the app window. */

import { randomUUID } from 'node:crypto';
import { PilotController } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { openChatPilotModel } from '../agentHost.js';
import { desktopControlService } from '../desktopControl/desktopControlService.js';
import { desktopSettings } from '../settings/settingsService.js';
import { sendToPrimaryWindow } from '../windowRegistry.js';
import { createFlexPilotHost } from './flexPilotHost.js';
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

/** The run as the Crew last heard of it. */
let presence = EMPTY_PILOT_PRESENCE;

export const flexPilot = createFlexPilotHost(
  new PilotController({
    bridge: desktopControlService,
    platform: platform(),
    planner: openChatPilotModel,
    // `store.read()` avoids `snapshot()`, which also decrypts every provider credential.
    allowAnyApp: () => desktopSettings.store.read().preferences.desktopControlAllowAnyApp === true,
    emit: (event) => {
      sendToPrimaryWindow(FLEX_PILOT_EVENT_CHANNEL, event);
      presence = reducePilotPresence(presence, event);
      voicePresenceBus.setFlexPilot(pilotPresence(presence));
    },
    newId: randomUUID,
  }),
);
