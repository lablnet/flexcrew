/**
 * The desktop's Flex Pilot host: the window asks, the host decides. Every
 * request is re-checked here (the window is a renderer, not a trusted
 * caller); runs, lease owners and confirmation ids are made by the host.
 * Kept free of Electron so it is tested with fakes; `flexPilotRuntime.ts`
 * supplies the real pieces.
 */

import type { PilotController, PilotStartRequest, PilotStartResult, PilotView } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { parseLiveToolCall } from '@flexcrew/core/services/voice/liveTools.js';
import { plainLine } from '@flexcrew/core/utils/text/plainLine.js';

/** Longest confirmation id the window may name; the host's own ids are far shorter. */
const MAX_ID_CHARS = 128;

export type FlexPilotSteerResult = { ok: true } | { ok: false; reason: string };

export type FlexPilotAnswerResult = 'accepted' | 'stale' | 'unknown' | 'invalid';

export interface FlexPilotHost {
  state(): PilotView | null;
  start(request: unknown): PilotStartResult;
  stop(): Promise<void>;
  answer(id: unknown, approved: unknown): FlexPilotAnswerResult;
  /** The user's words added to the running task `id`. */
  steer(id: unknown, text: unknown): FlexPilotSteerResult;
  /** A live call's `flex_pilot` call: runs the task and returns, when it ends, JSON for the model. */
  callTask(task: unknown, mode: unknown, app: unknown): Promise<string>;
  /** A live call's `flex_pilot_stop` call. */
  callStop(): Promise<string>;
  /** The call ended: the run it started stops; a run started in the app goes on. */
  callEnded(): Promise<void>;
  dispose(): Promise<void>;
}

/** Longest summary a call is told; the model reads it aloud. */
const MAX_CALL_SUMMARY_CHARS = 500;

export function createFlexPilotHost(controller: Pick<PilotController, 'view' | 'start' | 'stop' | 'answer' | 'steer' | 'dispose' | 'finished'>): FlexPilotHost {
  /** The run a live call started, so ending the call stops that run and no other. */
  let callRun: string | null = null;
  return {
    state: () => controller.view(),
    start(request) {
      if (typeof request !== 'object' || request === null || Array.isArray(request)) return { started: false, reason: 'invalid request' };
      // Only the known fields travel on: nothing else from the window reaches the run.
      const { task, mode, app, driveConsent, pace } = request as Record<string, unknown>;
      return controller.start({ task, mode, app, driveConsent, pace } as PilotStartRequest);
    },
    stop: () => controller.stop(),
    answer(id, approved) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS || typeof approved !== 'boolean') return 'invalid';
      return controller.answer(id, approved);
    },
    steer(id, text) {
      if (typeof id !== 'string' || !id || id.length > MAX_ID_CHARS) return { ok: false, reason: 'invalid request' };
      return controller.steer(id, text);
    },
    async callTask(task, mode, app) {
      // Checked again here with the same rules as the window: a call never asks for Drive or consent.
      const call = parseLiveToolCall('flex_pilot', { task, mode, app });
      if (call.tool !== 'pilot') return JSON.stringify({ ok: false, error: call.tool === 'invalid' ? call.error : 'invalid request' });
      const started = controller.start({ task: call.task, mode: call.mode, app: call.app });
      if (!started.started) return JSON.stringify({ ok: false, error: started.reason });
      callRun = started.id;
      try {
        const result = await controller.finished(started.id);
        if (!result) return JSON.stringify({ ok: false, error: 'the task ended before it could report' });
        return JSON.stringify({ ok: true, status: result.status, summary: plainLine(result.summary, MAX_CALL_SUMMARY_CHARS), steps: result.commands });
      } finally {
        if (callRun === started.id) callRun = null;
      }
    },
    async callStop() {
      await controller.stop();
      return JSON.stringify({ ok: true });
    },
    async callEnded() {
      const run = controller.view();
      if (callRun && run?.id === callRun) await controller.stop();
    },
    dispose: () => controller.dispose(),
  };
}
