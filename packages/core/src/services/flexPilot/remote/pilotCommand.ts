/**
 * What `flexcrew pilot` does, apart from reading its arguments: start a task over the local
 * connection, follow it until it ends, and say how it went. Host-agnostic (the CLI supplies the
 * connection and the output) so it is tested without a terminal.
 *
 * Exit codes: 0 the task finished; 1 it did not (refused, stuck, stopped, an error); 2 FlexCrew
 * could not be reached; 130 the user pressed Ctrl+C, which also stops the task.
 */

import { PILOT_NAME } from '../product.js';
import { RemotePilotUnavailableError } from './remoteClient.js';
import { REMOTE_LIMITS, type RemoteRequest, type RemoteStatus } from './remoteProtocol.js';

export type RemoteCall = (request: RemoteRequest) => Promise<unknown>;

export interface PilotCommandDeps {
  call: RemoteCall;
  print(line: string): void;
  error(line: string): void;
  /** Aborted when the user presses Ctrl+C. */
  signal?: AbortSignal;
}

export const EXIT = { done: 0, notDone: 1, unreachable: 2, interrupted: 130 } as const;

/** How often progress is checked while following a task. */
const FOLLOW_MS = 2000;

/** One line about a task, as the command prints it. */
export function statusText(status: RemoteStatus): string {
  switch (status.state) {
    case 'idle':
      return `${PILOT_NAME} is not working on a task.`;
    case 'unknown':
      return `No task ${status.id} is known (it may be from before FlexCrew restarted).`;
    case 'running':
      return status.waitingForYou
        ? `Waiting for your answer in FlexCrew (${status.steps} ${status.steps === 1 ? 'step' : 'steps'} so far).`
        : `${capitalize(status.phase)} · ${status.steps} ${status.steps === 1 ? 'step' : 'steps'}${status.app ? ` in ${status.app}` : ''}.`;
    case 'finished':
      return `${status.status === 'done' ? 'Done' : `Ended (${status.status})`}: ${status.summary || 'no summary'}`;
  }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Turn a failed call into the message and exit code the command ends with. */
function failure(error: unknown, deps: PilotCommandDeps): number {
  deps.error(error instanceof Error ? error.message : String(error));
  return error instanceof RemotePilotUnavailableError ? EXIT.unreachable : EXIT.notDone;
}

export interface PilotTaskInput {
  task: string;
  mode?: string;
  app?: string;
  /** False: print the task's id and return at once. */
  follow: boolean;
  json: boolean;
}

/** `flexcrew pilot "<task>"`. */
export async function runPilotTask(input: PilotTaskInput, deps: PilotCommandDeps): Promise<number> {
  let id: string;
  try {
    const started = (await deps.call({ op: 'run', task: input.task, mode: (input.mode ?? 'background') as never, app: input.app ?? null })) as { started: boolean; id?: string; reason?: string };
    if (!started.started || !started.id) {
      deps.error(started.reason ?? `${PILOT_NAME} did not start`);
      return EXIT.notDone;
    }
    id = started.id;
  } catch (error) {
    return failure(error, deps);
  }
  if (!input.follow) {
    deps.print(input.json ? JSON.stringify({ state: 'running', id }) : `Started ${id}. Follow it with: flexcrew pilot status ${id}`);
    return EXIT.done;
  }
  if (!input.json) deps.print(`${PILOT_NAME} is working (task ${id}). Press Ctrl+C to stop it.`);
  let last = '';
  try {
    for (;;) {
      if (deps.signal?.aborted) {
        await deps.call({ op: 'stop' }).catch(() => undefined);
        deps.error('Stopped.');
        return EXIT.interrupted;
      }
      const status = (await deps.call({ op: 'wait', id, timeoutMs: FOLLOW_MS })) as RemoteStatus;
      if (status.state !== 'running') {
        deps.print(input.json ? JSON.stringify(status) : statusText(status));
        return status.state === 'finished' && status.status === 'done' ? EXIT.done : EXIT.notDone;
      }
      const line = statusText(status);
      if (!input.json && line !== last) deps.print(line);
      last = line;
    }
  } catch (error) {
    return failure(error, deps);
  }
}

/** `flexcrew pilot status [id]`. */
export async function showPilotStatus(id: string | undefined, json: boolean, deps: PilotCommandDeps): Promise<number> {
  if (id !== undefined && (id.length > REMOTE_LIMITS.idChars || !/^[\w-]+$/.test(id))) {
    deps.error('That is not a task id.');
    return EXIT.notDone;
  }
  try {
    const status = (await deps.call({ op: 'status', id: id ?? null })) as RemoteStatus;
    deps.print(json ? JSON.stringify(status) : statusText(status));
    return EXIT.done;
  } catch (error) {
    return failure(error, deps);
  }
}

/** `flexcrew pilot stop`. */
export async function stopPilotTask(deps: PilotCommandDeps): Promise<number> {
  try {
    await deps.call({ op: 'stop' });
    deps.print(`${PILOT_NAME} stopped.`);
    return EXIT.done;
  } catch (error) {
    return failure(error, deps);
  }
}
