import type { DesktopAgentState } from './agent.js';

/** What a window that shows one chat may do. The host binds the window to its chat; no call names one. */
export interface ChatWindowApi {
  getState: () => Promise<DesktopAgentState | null>;
  send: (text: string) => Promise<{ started: boolean; state: DesktopAgentState | null }>;
  interrupt: () => Promise<void>;
  approve: (id: string, choice: 'once' | 'always' | 'deny') => Promise<void>;
  /** Close this window and open the chat in the main window. */
  openInApp: () => Promise<void>;
  onEvent: (cb: (event: { channel: string; payload: unknown }) => void) => () => void;
}
