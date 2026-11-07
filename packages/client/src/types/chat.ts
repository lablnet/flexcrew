import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';

export type { MessageAttachment, MessageAttachmentKind, StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';

export type ChatMessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'activity';

export type ChatMessageKind = 'text' | 'markdown' | 'diff' | 'output';

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  timestamp: string;
  kind?: ChatMessageKind;
  meta?: string;
  /** Provider:model captured for this reply, independent of the currently selected model. */
  model?: string;
  /** Tokens the model used for this reply (all steps of the turn), when the provider reported them. */
  usage?: { input: number; output: number };
  attachments?: MessageAttachment[];
  /** Id of the underlying user message; present when it can be edited. */
  sourceId?: string;
  /** Set when this user message has edited versions: shown as "‹ position / count ›". */
  branch?: { forkId: string; position: number; count: number };
}

export interface ToolOutputItem {
  type: 'tool-output';
  id: string;
  label: string;
  content: string;
  timestamp: string;
  pending?: boolean;
  attachments?: MessageAttachment[];
  /** Id of the activity message that announced this tool call, when there was one. Stable before and after the result arrives. */
  activityId?: string;
}

export type DisplayChatItem = ChatMessage | ToolOutputItem;
