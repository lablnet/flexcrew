import { useState, useEffect } from 'react';
import { Palette, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { DesignCanvasPatch, DesignDocument, DesignExportFormat } from '@flexcrew/core/types/design.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { ChatMessage } from '../../../shared/types.js';
import type { WorkspaceTab } from '../lib/workspacePicker.js';
import type { SlashCommandInfo } from '../../../shared/types.js';
import type { MessageAttachment } from '../../../shared/types.js';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import { ChatView } from '../components/chat/ChatView.js';
import { InputBar } from '../components/chat/InputBar.js';
import { DesignCanvas } from '../components/design/DesignCanvas.js';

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
  onPatchCanvas: (patch: DesignCanvasPatch) => void;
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
  onPatchCanvas,
  onPickWorkspace,
  pickingWorkspace,
}: DesignPageProps) {
  const [chatOpen, setChatOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-surface-canvas">
        <DesignCanvas
          document={designDocument}
          processing={processing}
          fullscreen
          onToggleFullscreen={() => setFullscreen(false)}
          onExport={onExport}
          onPatch={onPatchCanvas}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full relative">
      {chatOpen ? (
        <div className="flex w-[min(380px,45%)] shrink-0 flex-col min-h-0 border-r border-white/[0.06] bg-surface-sidebar">
          <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-white/[0.06]">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <Palette className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-white m-0 truncate">Design</h2>
              <p className="text-2xs text-muted-foreground m-0 truncate">{model}</p>
            </div>
            <div className="text-2xs text-muted-foreground tabular-nums">
              {Math.round(contextUsage.percent)}%
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(false)}
              title="Hide chat"
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          </div>

          <ChatView
            model={model}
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
      ) : (
        <div className="shrink-0 flex flex-col h-full min-h-0 items-center w-10 border-r border-white/[0.06] bg-surface-sidebar">
          <div className="flex-1 min-h-0" />
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            title="Show design chat"
            className={cn(
              'shrink-0 mb-3 p-1.5 rounded-lg hover:bg-white/[0.06] border-0 cursor-pointer bg-transparent transition',
              processing ? 'text-brand-light animate-pulse' : 'text-muted-foreground hover:text-white',
            )}
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex-1 min-w-0 min-h-0">
        <DesignCanvas
          document={designDocument}
          processing={processing}
          fullscreen={false}
          onToggleFullscreen={() => setFullscreen(true)}
          onExport={onExport}
          onPatch={onPatchCanvas}
        />
      </div>
    </div>
  );
}
