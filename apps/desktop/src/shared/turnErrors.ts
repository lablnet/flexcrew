/**
 * Message the host throws when a request needs the agent but a turn is already running.
 * Shared so the renderer can tell "busy, try again shortly" from a real failure.
 */
export const TURN_ALREADY_RUNNING = 'A turn is already running.';

export function isTurnAlreadyRunning(error: unknown): boolean {
  return (error instanceof Error ? error.message : String(error)).includes(TURN_ALREADY_RUNNING);
}
