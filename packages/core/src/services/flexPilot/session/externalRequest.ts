/**
 * A task that reaches Flex Pilot from outside the bar: a live call's model, the command line or
 * another program over the local connection. Pure. Such a request may never ask for Take over
 * (only the user can consent to it in the bar), it defaults to Background, and its fields are
 * checked here once for every way in.
 */

/** The modes a request from outside the bar may ask for: never Drive. */
export const EXTERNAL_PILOT_MODES = ['background', 'guide', 'dry-run'] as const;
export type ExternalPilotMode = (typeof EXTERNAL_PILOT_MODES)[number];

const MAX_TASK_CHARS = 4000;
const MAX_APP_CHARS = 200;

export type ExternalPilotRequest = { ok: true; task: string; mode: ExternalPilotMode; app: string | null } | { ok: false; error: string };

/** Read `task`, `mode` and `app` from untrusted arguments; nothing else is read. */
export function externalPilotRequest(args: { task?: unknown; mode?: unknown; app?: unknown }): ExternalPilotRequest {
  const task = typeof args.task === 'string' ? args.task.trim() : '';
  if (!task) return { ok: false, error: 'empty task' };
  if (task.length > MAX_TASK_CHARS) return { ok: false, error: `the task is longer than ${MAX_TASK_CHARS} characters` };
  const mode = args.mode === undefined || args.mode === null || args.mode === '' ? 'background' : args.mode;
  if (!(EXTERNAL_PILOT_MODES as readonly unknown[]).includes(mode)) return { ok: false, error: `mode must be one of ${EXTERNAL_PILOT_MODES.join(', ')}` };
  const app = typeof args.app === 'string' && args.app.trim() ? args.app.trim() : null;
  if (app && app.length > MAX_APP_CHARS) return { ok: false, error: 'the app name is too long' };
  return { ok: true, task, mode: mode as ExternalPilotMode, app };
}
