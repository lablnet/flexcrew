import type { ContextUsage } from '@agentbuild/core/types/core.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import type { SubagentEntry } from '@agentbuild/core/services/subagentRegistry.js';
import type { CoworkProject } from '@agentbuild/core/services/coworkProjectStore.js';

export interface DeliverableFile {
  name: string;
  path: string;
}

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
  agentMode: AgentMode;
  role: string;
  messages: ChatMessage[];
  processing: boolean;
  contextUsage: ContextUsage;
  subagents: SubagentEntry[];
  vmStatus: { ready: boolean; message: string; backend?: string };
  coworkProjects: CoworkProject[];
  coworkProjectId?: string;
  connectedDirs: string[];
  deliverables: DeliverableFile[];
}

export type ApprovalChoice = 'once' | 'always' | 'deny';

export interface SlashCommandInfo {
  name: string;
  aliases: string[];
  help: string;
  usage: string;
}