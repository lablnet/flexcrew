import type { ContextUsage } from '@agentbuild/core/types/core.js';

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

export interface DesktopAgentState {
  projectRoot: string;
  sessionName: string;
  model: string;
  messages: ChatMessage[];
  processing: boolean;
  contextUsage: ContextUsage;
}

export type ApprovalChoice = 'once' | 'always' | 'deny';

export interface SlashCommandInfo {
  name: string;
  aliases: string[];
  help: string;
  usage: string;
}