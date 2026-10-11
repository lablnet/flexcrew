import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import { CHAT_MIN_WIDTH } from '../lib/layout/sidePanels.js';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import type { SubagentEntry } from '../../../shared/types/agent.js';
import type { ChatMessage, MessageAttachment, SkillInfo, SlashCommandInfo } from '../../../shared/types.js';
import type { ActiveTab } from '../lib/navigation.js';
import type { MainView } from '../../../shared/types/workspace.js';
import type { DeliverableFile } from '../../../shared/types/chat.js';
import { ChatHeader } from '../components/chat/ChatHeader.js';
import { ChatView } from '../components/chat/ChatView.js';
import { TerminalDrawer, TerminalToggle } from '../components/terminal/TerminalDrawer.js';
import { InputBar } from '../components/chat/InputBar.js';
import { useSubagentCards } from '../hooks/useSubagentCards.js';
import { ScheduleRunBanner } from '../components/shell/ScheduleRunBanner.js';
import { ArtifactPreviewPane } from '../components/chat/ArtifactPreviewPane.js';
import { useChatLayout } from '../hooks/useChatLayout.js';
import type { WorkspaceTab } from '../lib/workspacePicker.js';
import { ServerMachinePicker } from '../components/server/ServerMachinePicker.js';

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
  skills?: SkillInfo[];
  subagents: SubagentEntry[];
  deliverables?: DeliverableFile[];
  /** The machine this chat works on, when its folder is on another computer. */
  remote?: { machine: string; folder: string };
  permissionMode?: PermissionMode;
  /** The Worktree toggle of the open chat. */
  worktree?: import('../../../shared/types/worktree.js').WorktreeState;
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
  startServerChat: (machineId: string) => Promise<void>;
}

export function AgentChatPage({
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
  skills,
  subagents,
  permissionMode,
  worktree,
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
  deliverables = [],
  remote,
  startServerChat,
}: AgentChatPageProps) {
  const { showPreview, togglePreview, activeArtifactUrl, setActiveArtifactUrl } = useChatLayout(deliverables, `${projectRoot}:${sessionName}`);

  const renderSubagentCard = useSubagentCards(messages, subagents);
  return (
    <main className="chat-main flex min-h-0 flex-1 flex-col" style={{ minWidth: CHAT_MIN_WIDTH }}>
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
        previewOpen={showPreview}
        onTogglePreview={togglePreview}
        remote={remote}
      />

      {viewingScheduleRun && (
        <ScheduleRunBanner
          scheduleName={viewingScheduleRun.scheduleName}
          startedAt={viewingScheduleRun.startedAt}
          processing={processing}
          onDismiss={onClearViewingScheduleRun}
        />
      )}

      <div className="flex-1 flex min-h-0 min-w-0 relative">
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          {/* A Server chat works on one machine: until it has one, choosing it is all there is to do. */}
          {activeTab === 'server' && !remote ? (
            <ServerMachinePicker startServerChat={startServerChat} />
          ) : (
            <>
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
                commands={commands}
                skills={skills}
                permissionMode={permissionMode}
                onSetPermissionMode={onSetPermissionMode}
                onSend={onSend}
                onPickCoworkFolder={onPickCoworkFolder}
                onRemoveCoworkFolder={onRemoveCoworkFolder}
                onSetCoworkPrimaryFolder={onSetCoworkPrimaryFolder}
                onCreateCoworkProject={onOpenProjects}
                renderToolOutput={renderSubagentCard}
              />

              <InputBar
                  agentMode={agentMode}
                  activeTab={activeTab}
                  sessionName={sessionName}
                  codeWorkspaceFolder={codeWorkspaceFolder ?? undefined}
                  coworkWorkspaceFolder={coworkWorkspaceFolder ?? undefined}
                  coworkConnectedDirs={connectedDirs}
                  processing={processing}
                  commands={commands}
                  skills={skills}
                  permissionMode={permissionMode}
                  worktree={worktree}
                  onSetPermissionMode={onSetPermissionMode}
                  onInterrupt={onInterrupt}
                  onPickWorkspace={onPickWorkspace}
                  pickingWorkspace={pickingWorkspace}
                />
            </>
          )}
          <TerminalToggle />
          <TerminalDrawer />
        </div>

        {showPreview && (
          <div className="w-96 min-w-[320px] max-w-[50%] h-full shrink-0 z-20">
            <ArtifactPreviewPane
              artifactUrl={activeArtifactUrl}
              deliverables={deliverables}
              onSelectArtifact={setActiveArtifactUrl}
              onClose={togglePreview}
            />
          </div>
        )}
      </div>
    </main>
  );
}
