export type ChatMessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'activity';

export type ChatMessageKind = 'text' | 'markdown' | 'diff' | 'output';

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  timestamp: string;
  kind?: ChatMessageKind;
  meta?: string;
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
}

export type DisplayChatItem = ChatMessage | ToolOutputItem;