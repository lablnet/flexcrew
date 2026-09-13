import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import type { ChatMessage } from './chat.js';

export interface SideChatRequest {
  id: string;
  sessionName: string;
  projectRoot: string;
  text: string;
  /** Files already staged for the conversation this side chat branches from (`attachments:stage-blobs` / the pickers). */
  attachments?: MessageAttachment[];
}

export type SideChatUpdate =
  | { type: 'message'; message: ChatMessage }
  | { type: 'stream'; text: string };

export type SideChatEvent = { id: string } & SideChatUpdate;
