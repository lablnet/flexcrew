import type { ApprovalChoice } from '@agentbuild/core/types/core.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { Question } from '@agentbuild/core/types/qa.js';
import type { SessionMeta } from '@agentbuild/core/types/session.js';
import type { ChatMessage, MessageAttachment, StagedAttachmentInput } from './chat.js';
import type { ScheduleRun } from '@agentbuild/core/types/schedule.js';
import type { DesktopAgentState } from './agent.js';
import type { SlashCommandInfo } from './commands.js';
import type { ScheduleInput, WorkspaceFile } from './workspace.js';

export type { ApprovalChoice };

export interface AgentApi {
  init: (projectRoot?: string) => Promise<DesktopAgentState>;
  listSessions: () => Promise<SessionMeta[]>;
  switchSession: (name: string) => Promise<DesktopAgentState>;
  newSession: (mode?: import('@agentbuild/core/types/agent.js').AgentMode) => Promise<DesktopAgentState>;
  sendMessage: (
    text: string,
    attachmentInputs?: StagedAttachmentInput[],
    existingAttachments?: MessageAttachment[],
  ) => Promise<DesktopAgentState | null>;
  pickAttachmentFiles: (sessionName: string) => Promise<MessageAttachment[]>;
  pickAttachmentDirectory: (sessionName: string) => Promise<MessageAttachment | null>;
  stageAttachmentBlobs: (sessionName: string, blobs: StagedAttachmentInput[]) => Promise<MessageAttachment[]>;
  readAttachmentPreview: (storedPath: string) => Promise<{ dataUrl?: string; text?: string; isImage: boolean }>;
  interrupt: () => Promise<DesktopAgentState | null>;
  approve: (id: string, choice: ApprovalChoice) => void;
  submitQA: (id: string, answers: Record<string, string>) => void;
  cancelQA: (id: string) => void;
  getState: () => Promise<DesktopAgentState | null>;
  listCommands: () => Promise<SlashCommandInfo[]>;
  setMode: (mode: 'build' | 'chat' | 'cowork' | 'design') => Promise<DesktopAgentState>;
  getDesignDocument: () => Promise<import('@agentbuild/core/types/design.js').DesignDocument | null>;
  exportDesign: (format: 'fig' | 'xd' | 'svg') => Promise<string | null>;
  patchDesignCanvas: (
    patch: import('@agentbuild/core/types/design.js').DesignCanvasPatch,
  ) => Promise<import('@agentbuild/core/types/design.js').DesignDocument | null>;
  listBackgroundTasks: () => Promise<import('@agentbuild/core/types/task.js').BackgroundTask[]>;
  stopBackgroundTask: (
    taskId: string,
  ) => Promise<import('@agentbuild/core/types/task.js').BackgroundTask[]>;
  onCanvasUpdated: (
    cb: (data: { designDocument: import('@agentbuild/core/types/design.js').DesignDocument | null }) => void,
  ) => () => void;
  addConnectedFolders: (folders: string[]) => Promise<DesktopAgentState>;
  selectCoworkProject: (id: string) => Promise<DesktopAgentState>;
  createCoworkProject: (
    name?: string,
    options?: {
      description?: string;
      instructions?: string;
      workDir?: string;
      source?: 'scratch' | 'import' | 'existing';
    }
  ) => Promise<DesktopAgentState>;
  updateCoworkProject: (project: CoworkProject) => Promise<DesktopAgentState>;
  deleteCoworkProject: (id: string) => Promise<DesktopAgentState>;
  importCoworkFromChat: (sessionName?: string) => Promise<DesktopAgentState>;
  setPermissionMode: (mode: PermissionMode) => Promise<DesktopAgentState>;
  saveSchedule: (input: ScheduleInput) => Promise<DesktopAgentState>;
  deleteSchedule: (id: string) => Promise<DesktopAgentState>;
  runSchedule: (id: string) => Promise<DesktopAgentState>;
  getScheduleRuns: (scheduleId: string) => Promise<ScheduleRun[]>;
  viewScheduleRun: (runId: string) => Promise<DesktopAgentState>;
  clearViewingScheduleRun: () => Promise<DesktopAgentState | null>;
  pickConnectedFolders: () => Promise<DesktopAgentState | null>;
  pickCoworkFolder: () => Promise<DesktopAgentState | null>;
  removeCoworkFolder: (folderPath: string) => Promise<DesktopAgentState>;
  setCoworkPrimaryFolder: (folderPath: string) => Promise<DesktopAgentState>;
  listFolderFiles: (rootDir: string, relativePath?: string) => Promise<WorkspaceFile[]>;
  pickCodeFolder: () => Promise<DesktopAgentState | null>;
  pickDesignFolder: () => Promise<DesktopAgentState | null>;
  setCodeWorkspace: (folder: string) => Promise<DesktopAgentState>;
  setDesignWorkspace: (folder: string) => Promise<DesktopAgentState>;
  setCoworkWorkspace: (folder: string) => Promise<DesktopAgentState>;
  applyWorkspaceFolder: (
    mode: import('@agentbuild/core/types/agent.js').AgentMode,
    folder: string,
  ) => Promise<DesktopAgentState>;
  applyWorkspaceFolders: (folders: string[]) => Promise<DesktopAgentState>;
  pickProject: () => Promise<DesktopAgentState | null>;
  onState: (cb: (state: DesktopAgentState) => void) => () => void;
  onTurnStart: (cb: () => void) => () => void;
  onTurnEnd: (cb: () => void) => () => void;
  onAppendMessage: (cb: (message: ChatMessage) => void) => () => void;
  onProcessing: (cb: (data: { processing: boolean; status?: string }) => void) => () => void;
  onStreamToken: (cb: (data: { token: string; full: string }) => void) => () => void;
  onStreamStart: (cb: () => void) => () => void;
  onStreamEnd: (cb: (data: { text: string }) => void) => () => void;
  onToolStart: (cb: (data: { action: string; target: string }) => void) => () => void;
  onApprovalNeeded: (cb: (data: { id: string; type: string; details: string }) => void) => () => void;
  onQANeeded: (cb: (data: { id: string; questions: Question[] }) => void) => () => void;
  onError: (cb: (data: { message: string }) => void) => () => void;
  onScheduleRun: (cb: (data: { taskId: string; runId: string; name: string; status: string }) => void) => () => void;
  onScheduleRunEnd: (cb: (data: { taskId: string; runId: string }) => void) => () => void;
}

declare global {
  interface Window {
    agentApi: AgentApi;
  }
}