/**
 * The desktop's Flex Pilot host: the window asks, the host decides. Every
 * request is re-checked here (the window is a renderer, not a trusted
 * caller); runs, lease owners and confirmation ids are made by the host.
 * Kept free of Electron so it is tested with fakes; `flexPilotRuntime.ts`
 * supplies the real pieces.
 */

import type { PilotController, PilotStartRequest, PilotStartResult, PilotView } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';

/** Longest confirmation id the window may name; the host's own ids are far shorter. */
const MAX_ID_CHARS = 128;

export type FlexPilotAnswerResult = 'accepted' | 'stale' | 'unknown' | 'invalid';

export interface FlexPilotHost {
  state(): PilotView | null;
  start(request: unknown): PilotStartResult;
  stop(): Promise<void>;
  answer(id: unknown, approved: unknown): FlexPilotAnswerResult;
  dispose(): Promise<void>;
}

export function createFlexPilotHost(controller: Pick<PilotController, 'view' | 'start' | 'stop' | 'answer' | 'dispose'>): FlexPilotHost {
  return {
    state: () => controller.view(),
    start(request) {
      if (typeof request !== 'object' || request === null || Array.isArray(request)) return { started: false, reason: 'invalid request' };
      // Only the known fields travel on: nothing else from the window reaches the run.
      const { task, mode, app, driveConsent } = request as Record<string, unknown>;
      return controller.start({ task, mode, app, driveConsent } as PilotStartRequest);
    },
    stop: () => controller.stop(),
    answer(id, approved) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS || typeof approved !== 'boolean') return 'invalid';
      return controller.answer(id, approved);
    },
    dispose: () => controller.dispose(),
  };
}
