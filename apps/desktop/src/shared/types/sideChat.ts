import type { ChatMessage } from './chat.js';

export interface SideChatRequest {
  id: string;
  sessionName: string;
  projectRoot: string;
  text: string;
}

export type SideChatUpdate =
  | { type: 'message'; message: ChatMessage }
  | { type: 'stream'; text: string };

export type SideChatEvent = { id: string } & SideChatUpdate;
