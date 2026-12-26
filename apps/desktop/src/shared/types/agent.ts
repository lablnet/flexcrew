import type { UsageTotals } from '@flexcrew/core/services/budget/usageBudget.js';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { SubagentEntry } from '@flexcrew/core/types/subagent.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ScheduledTask, ScheduleRun } from '@flexcrew/core/types/schedule.js';
import type { TaskTodo } from '@flexcrew/core/types/taskTodo.js';
import type { DesignDocument } from '@flexcrew/core/types/design.js';
import type { DiagramDocument } from '@flexcrew/core/types/diagram.js';
import type { ChatMessage, DeliverableFile } from './chat.js';
import type { ContextFile, WorkspaceFile } from './workspace.js';

export interface SkillInfo {
  name: string;
  description: string;
  source?: string;
  accessLabel?: string;
}

export interface DesktopAgentState {
  projectRoot: string;
  sessionName: string;
  model: string;
  agentMode: AgentMode;
  role: string;
  messages: ChatMessage[];
  processing: boolean;
  sideChatGeneration?: number;
  contextUsage: ContextUsage;
  subagents: SubagentEntry[];
  vmStatus: { ready: boolean; message: string; backend?: string };
  coworkProjects: CoworkProject[];
  coworkProjectId?: string;
  connectedDirs: string[];
  /** Persisted Cowork workspace folder (global desktop preference). */
  coworkWorkspaceFolder: string | null;
  /** Persisted Code workspace folder (global desktop preference). */
  codeWorkspaceFolder: string | null;
  /** Persisted Design workspace folder (global desktop preference). */
  designWorkspaceFolder: string | null;
  /** Persisted Diagram workspace folder (global desktop preference). */
  diagramWorkspaceFolder: string | null;
  deliverables: DeliverableFile[];
  schedules: ScheduledTask[];
  permissionMode: PermissionMode;
  workspaceFiles: WorkspaceFile[];
  contextFiles: ContextFile[];
  /** Live task steps from plan_task / update_todos; empty when no plan exists. */
  todos: TaskTodo[];
  /** What this chat has used since it was opened, and everything used today across chats. */
  usage: { session: UsageTotals; day: UsageTotals };
  /** The Worktree toggle of this chat (filled in by the host for Code chats). */
  worktree?: import('./worktree.js').WorktreeState;
  /** An incognito chat: nothing of it is saved, it has no memory and it ends when it is left. */
  incognito?: boolean;
  /** Research is on for this chat: each turn is answered as a research task with cited sources. */
  research?: boolean;
  /** The chat works in a folder on another machine (name of the machine and the folder there). */
  remote?: { machine: string; folder: string };
  /** Messages other chats left for this one, and whether this chat refuses them. */
  sessionNotes?: { notes: import('@flexcrew/core/services/sessions/noteMessage.js').SessionNote[]; blocked: boolean };
  /**
   * Set for a moment when a chat that is working starts being shown: what its turn has shown so far
   * (the window missed those events while another chat was open) and the text it is writing.
   */
  liveTurn?: { items: import('../types.js').ChatMessage[]; streaming: string };
  /** A wake-up the chat's agent set and that has not fired yet (it will continue by itself then). */
  wakeUp?: import('@flexcrew/core/services/agent/wakeUps.js').PendingWakeUp | null;
  /** Set while the chat is held at a spending limit, waiting for Resume or a raised limit. */
  budgetPause: { key: string; message: string } | null;
  /** Available skills for quick mention and loading via @mentions. */
  skills?: SkillInfo[];
  /** Live design canvas for the active design session. */
  designDocument?: DesignDocument | null;
  /** Live diagram workbook for the active diagram session. */
  diagramDocument?: DiagramDocument | null;
  /** When viewing a past schedule run in Cowork chat. */
  viewingScheduleRun?: {
    runId: string;
    scheduleId: string;
    scheduleName: string;
    startedAt: string;
  } | null;
}

export type { SubagentEntry } from '@flexcrew/core/types/subagent.js';
export type { ScheduleRun };
