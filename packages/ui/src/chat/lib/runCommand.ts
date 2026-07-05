import { runnableCommand } from '@flexcrew/core/services/terminal/commandLine.js';

/** Where the Run button of a command block is in its life. */
export type RunCommandState =
  | { phase: 'idle' }
  | { phase: 'starting' }
  | { phase: 'started' }
  | { phase: 'failed'; message: string };

export const RUN_IDLE: RunCommandState = { phase: 'idle' };

const MAX_REASON_CHARS = 200;

/** The command a block may run, or null when the host cannot run commands or the block is not one command. */
export function commandToRun(language: string, code: string, hostCanRun: boolean): string | null {
  return hostCanRun ? runnableCommand(language, code) : null;
}

/** Short, plain reason shown beside the block when the command could not be started. */
export function runFailureMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  // Electron prefixes IPC failures with the channel; keep only what the host said.
  const reason = raw.replace(/^Error invoking remote method '[^']*':\s*(Error:\s*)?/, '').trim();
  if (!reason) return 'The command could not be started.';
  return reason.length > MAX_REASON_CHARS ? `${reason.slice(0, MAX_REASON_CHARS)}…` : reason;
}

export function runButtonLabel(state: RunCommandState): string {
  if (state.phase === 'starting') return 'Starting…';
  if (state.phase === 'started') return 'Started';
  return 'Run';
}
