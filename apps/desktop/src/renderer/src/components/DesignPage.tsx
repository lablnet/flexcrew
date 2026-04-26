import { Palette } from 'lucide-react';
import type { DesignDocument, DesignExportFormat } from '@agentbuild/core/types/design.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import type { ChatMessage } from '../../../shared/types.js';
import type { WorkspaceTab } from '../lib/workspacePicker.js';
import type { SlashCommandInfo } from '../../../shared/types.js';
import type { MessageAttachment } from '../../../shared/types.js';
import type { ContextUsage } from '@agentbuild/core/types/core.js';
import { ChatView } from './ChatView.js';
import { InputBar } from './InputBar.js';
import { DesignCanvas } from './DesignCanvas.js';

interface DesignPageProps {
  sessionName: string;
  model: string;
  agentMode: AgentMode;
  contextUsage: ContextUsage;
  designWorkspaceFolder?: string | null;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  commands: SlashCommandInfo[];
  designDocument?: DesignDocument | null;
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt: () => void;
  onExport: (format: DesignExportFormat) => void;
  onPickWorkspace?: (tab: WorkspaceTab) => void;
  pickingWorkspace?: boolean;
}

export function DesignPage({
  sessionName,
  model,
  agentMode,
  contextUsage,
  designWorkspaceFolder,
  messages,
  streamText,
  processing,
  status,
  error,
  commands,
  designDocument,
  onSend,
  onInterrupt,
  onExport,
  onPickWorkspace,
  pickingWorkspace,
}: DesignPageProps) {
  return (
    <div className="flex h-full min-h-0 w-full">
      <div className="flex w-[380px] shrink-0 flex-col min-h-0 border-r border-white/[0.06] bg-[#0f0f12]">
        <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-white/[0.06]">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#6366f1] to-[#8b5cf6] flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <Palette className="h-4 w-4 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-white m-0 truncate">Design</h2>
            <p className="text-[10px] text-muted-foreground m-0 truncate">{model}</p>
          </div>
          <div className="text-[10px] text-muted-foreground tabular-nums">
            {Math.round((contextUsage.used / Math.max(contextUsage.limit, 1)) * 100)}%
          </div>
        </div>

        <ChatView
          agentMode={agentMode}
          activeTab="design"
          sessionName={sessionName}
          messages={messages}
          streamText={streamText}
          processing={processing}
          status={status}
          error={error}
          onSend={onSend}
        />

        <InputBar
          agentMode={agentMode}
          activeTab="design"
          sessionName={sessionName}
          designWorkspaceFolder={designWorkspaceFolder ?? undefined}
          processing={processing}
          commands={commands}
          onSend={onSend}
          onInterrupt={onInterrupt}
          onPickWorkspace={onPickWorkspace}
          pickingWorkspace={pickingWorkspace}
        />
      </div>

      <div className="flex-1 min-w-0 min-h-0">
        <DesignCanvas
          document={designDocument}
          processing={processing}
          onExport={onExport}
        />
      </div>
    </div>
  );
}