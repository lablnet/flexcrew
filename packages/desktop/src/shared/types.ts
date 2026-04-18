export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  timestamp: string;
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