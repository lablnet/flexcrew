export type ChatMessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'activity';

export type ChatMessageKind = 'text' | 'markdown' | 'diff' | 'output';

export type {
  MessageAttachment,
  MessageAttachmentKind,
  StagedAttachmentInput,
} from '@flexcrew/core/types/attachment.js';

import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  timestamp: string;
  kind?: ChatMessageKind;
  meta?: string;
  /** Provider:model captured for this reply, independent of the currently selected model. */
  model?: string;
  attachments?: MessageAttachment[];
}

export interface DeliverableFile {
  name: string;
  path: string;
}

export interface ToolOutputItem {
  type: 'tool-output';
  id: string;
  label: string;
  content: string;
  timestamp: string;
  pending?: boolean;
  attachments?: MessageAttachment[];
}

export type DisplayChatItem = ChatMessage | ToolOutputItem;
