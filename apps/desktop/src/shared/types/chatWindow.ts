import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import type { DesktopAgentState } from './agent.js';

/** What a window that shows one chat may do. The host binds the window to its chat; no call names one. */
export interface ChatWindowApi {
  getState: () => Promise<DesktopAgentState | null>;
  send: (text: string, attachments?: MessageAttachment[]) => Promise<{ started: boolean; state: DesktopAgentState | null }>;
  /** Stage chosen files for this window's chat; they are sent with the next message. */
  stage: (blobs: Array<{ name: string; mimeType?: string; data: string }>) => Promise<MessageAttachment[]>;
  /** Add a waiting message to this chat's running turn. Resolves false when the turn cannot take it. */
  steer: (id: string, text: string, attachments?: MessageAttachment[]) => Promise<boolean>;
  /** Take back a message added to the running turn that the agent has not taken yet. */
  withdrawSteer: (id: string) => Promise<boolean>;
  interrupt: () => Promise<void>;
  approve: (id: string, choice: 'once' | 'always' | 'deny') => Promise<void>;
  /** Close this window and open the chat in the main window. */
  openInApp: () => Promise<void>;
  onEvent: (cb: (event: { channel: string; payload: unknown }) => void) => () => void;
}
