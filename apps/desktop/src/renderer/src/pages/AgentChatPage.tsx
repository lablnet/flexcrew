import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import type { SubagentEntry } from '../../../shared/types/agent.js';
import type { ChatMessage } from '../../../shared/types.js';
import type { MessageAttachment } from '../../../shared/types.js';
import type { SlashCommandInfo } from '../../../shared/types.js';
import type { ActiveTab } from '../lib/navigation.js';
import type { MainView } from '../../../shared/types/workspace.js';
import { ChatHeader } from '../components/chat/ChatHeader.js';
import { ChatView } from '../components/chat/ChatView.js';
import { InputBar } from '../components/chat/InputBar.js';
import { SubagentPanel } from '../components/chat/SubagentPanel.js';
import { ScheduleRunBanner } from '../components/shell/ScheduleRunBanner.js';
import type { WorkspaceTab } from '../lib/workspacePicker.js';

interface ViewingScheduleRun {
  scheduleName: string;
  startedAt: string;
}

interface AgentChatPageProps {
  mainView: MainView;
  activeTab: ActiveTab;
  sessionName: string;
  model: string;
  contextUsage: ContextUsage;
  agentMode: AgentMode;
  projectRoot: string;
  connectedDirs: string[];
  coworkProjectName?: string;
  vmStatus: { ready: boolean; message: string; backend?: string };
  coworkWorkspaceFolder?: string | null;
  codeWorkspaceFolder?: string | null;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  commands: SlashCommandInfo[];
  subagents: SubagentEntry[];
  permissionMode?: PermissionMode;
  onSetPermissionMode?: (mode: PermissionMode) => void;
  viewingScheduleRun?: ViewingScheduleRun | null;
  onModeChange: (mode: AgentMode) => void;
  onConnectFolders: () => void;
  onClearViewingScheduleRun: () => void;
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt: () => void;
  onPickCoworkFolder: () => void;
  onRemoveCoworkFolder: (path: string) => void;
  onSetCoworkPrimaryFolder: (path: string) => void;
  onOpenProjects: () => void;
  onPickWorkspace: (tab: WorkspaceTab) => void;
  pickingWorkspace: boolean;
}

export function AgentChatPage({
  mainView,
  activeTab,
  sessionName,
  model,
  contextUsage,
  agentMode,
  projectRoot,
  connectedDirs,
  coworkProjectName,
  vmStatus,
  coworkWorkspaceFolder,
  codeWorkspaceFolder,
  messages,
  streamText,
  processing,
  status,
  error,
  commands,
  subagents,
  permissionMode,
  onSetPermissionMode,
  viewingScheduleRun,
  onModeChange,
  onConnectFolders,
  onClearViewingScheduleRun,
  onSend,
  onInterrupt,
  onPickCoworkFolder,
  onRemoveCoworkFolder,
  onSetCoworkPrimaryFolder,
  onOpenProjects,
  onPickWorkspace,
  pickingWorkspace,
}: AgentChatPageProps) {
  return (
    <main className="chat-main flex min-h-0 min-w-0 flex-1 flex-col">
      <ChatHeader
        sessionName={sessionName}
        model={model}
        contextUsage={contextUsage}
        agentMode={agentMode}
        projectRoot={projectRoot}
        connectedDirs={connectedDirs}
        coworkProjectName={coworkProjectName}
        vmStatus={vmStatus}
        onModeChange={onModeChange}
        onConnectFolders={onConnectFolders}
      />

      {viewingScheduleRun && (
        <ScheduleRunBanner
          scheduleName={viewingScheduleRun.scheduleName}
          startedAt={viewingScheduleRun.startedAt}
          processing={processing}
          onDismiss={onClearViewingScheduleRun}
        />
      )}

      {mainView !== 'chat' && <SubagentPanel subagents={subagents} />}

      <ChatView
        model={model}
        agentMode={agentMode}
        activeTab={activeTab}
        sessionName={sessionName}
        coworkWorkspaceFolder={coworkWorkspaceFolder ?? undefined}
        coworkConnectedDirs={connectedDirs}
        codeWorkspaceFolder={codeWorkspaceFolder ?? undefined}
        messages={messages}
        streamText={streamText}
        processing={processing}
        status={status}
        error={error}
        permissionMode={permissionMode}
        onSetPermissionMode={onSetPermissionMode}
        onSend={onSend}
        onPickCoworkFolder={onPickCoworkFolder}
        onRemoveCoworkFolder={onRemoveCoworkFolder}
        onSetCoworkPrimaryFolder={onSetCoworkPrimaryFolder}
        onCreateCoworkProject={onOpenProjects}
      />

      {!(activeTab === 'cowork' && messages.length === 0 && !processing && !streamText) && (
        <InputBar
          agentMode={agentMode}
          activeTab={activeTab}
          sessionName={sessionName}
          codeWorkspaceFolder={codeWorkspaceFolder ?? undefined}
          coworkWorkspaceFolder={coworkWorkspaceFolder ?? undefined}
          coworkConnectedDirs={connectedDirs}
          processing={processing}
          commands={commands}
          permissionMode={permissionMode}
          onSetPermissionMode={onSetPermissionMode}
          onSend={onSend}
          onInterrupt={onInterrupt}
          onPickWorkspace={onPickWorkspace}
          pickingWorkspace={pickingWorkspace}
        />
      )}
    </main>
  );
}
