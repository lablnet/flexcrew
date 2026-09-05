import type { createDesktopSession } from './session.js';
import type { createDesktopTurns } from './turns.js';
import type { SessionHostLike } from './sessionHostRegistry.js';

export type SessionModule = ReturnType<typeof createDesktopSession>;
export type TurnModule = ReturnType<typeof createDesktopTurns>;

/** One chat's host: its session module (agent, folder, history) and its turn module (running a turn, approvals). */
export interface DesktopHost extends SessionHostLike {
  session: SessionModule;
  turns: TurnModule;
}
