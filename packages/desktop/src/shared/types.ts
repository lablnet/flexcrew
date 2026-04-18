export type ChatMessageRole = 'user' | 'assistant' | 'system' | 'tool' | 'activity';

export type ChatMessageKind = 'text' | 'markdown' | 'diff';

export interface ChatMessage {
  id: string;
  role: ChatMessageRole;
  content: string;
  timestamp: string;
  kind?: ChatMessageKind;
  meta?: string;
}

export interface DesktopAgentState {
  projectRoot: string;
  sessionName: string;
  model: string;
  messages: ChatMessage[];
  processing: boolean;
}

export type ApprovalChoice = 'once' | 'always' | 'deny';

export interface SlashCommandInfo {
  name: string;
  aliases: string[];
  help: string;
  usage: string;
}