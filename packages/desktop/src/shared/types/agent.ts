import type { ContextUsage } from '@agentbuild/core/types/core.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import type { SubagentEntry } from '@agentbuild/core/types/subagent.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ChatMessage, DeliverableFile } from './chat.js';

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
  /** Persisted Cowork workspace folder (global desktop preference). */
  coworkWorkspaceFolder: string | null;
  deliverables: DeliverableFile[];
}