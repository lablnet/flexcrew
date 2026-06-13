import { useEffect, useState } from 'react';
import {
  GitBranch,
  PanelLeftClose,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { cn } from '@lablnet/ui';
import type {
  DiagramCanvasPatch,
  DiagramDocument,
  DiagramExportFormat,
} from '@flexcrew/core/types/diagram.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import type { ChatMessage, MessageAttachment, SlashCommandInfo } from '../../../shared/types.js';
import type { WorkspaceTab } from '../lib/workspacePicker.js';
import { ChatView } from '../components/chat/ChatView.js';
import { InputBar } from '../components/chat/InputBar.js';
import { DiagramStudio } from '../components/diagram/DiagramStudio.js';
import { useSplitPaneResize } from '../hooks/useSplitPaneResize.js';

interface DiagramPageProps {
  sessionName: string;
  model: string;
  agentMode: AgentMode;
  contextUsage: ContextUsage;
  diagramWorkspaceFolder?: string | null;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  commands: SlashCommandInfo[];
  diagramDocument?: DiagramDocument | null;
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt: () => void;
  onExport: (
    format: DiagramExportFormat,
    options?: { pageId?: string; svgMarkup?: string; background?: string; scale?: number },
  ) => Promise<string | null>;
  onPatchDiagram: (patch: DiagramCanvasPatch) => void | Promise<unknown>;
  onRestoreRevision: (pageId: string | undefined, revisionId: string) => void | Promise<unknown>;
  onPickWorkspace?: (tab: WorkspaceTab) => void;
  pickingWorkspace?: boolean;
}

export function DiagramPage({
  sessionName,
  model,
  agentMode,
  contextUsage,
  diagramWorkspaceFolder,
  messages,
  streamText,
  processing,
  status,
  error,
  commands,
  diagramDocument,
  onSend,
  onInterrupt,
  onExport,
  onPatchDiagram,
  onRestoreRevision,
  onPickWorkspace,
  pickingWorkspace,
}: DiagramPageProps) {
  const [chatOpen, setChatOpen] = useState(true);
  const [studioOpen, setStudioOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const chatSplit = useSplitPaneResize({ initialWidth: 380, minWidth: 280, maxWidth: 640 });

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const hideChat = () => {
    setChatOpen(false);
    setStudioOpen(true);
  };

  const hideStudio = () => {
    setStudioOpen(false);
    setChatOpen(true);
  };

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 bg-surface-canvas">
        <DiagramStudio
          document={diagramDocument}
          processing={processing}
          fullscreen
          chatOpen={chatOpen}
          hasWorkspaceFolder={!!diagramWorkspaceFolder}
          onToggleFullscreen={() => setFullscreen(false)}
          onPatch={onPatchDiagram}
          onRestoreRevision={onRestoreRevision}
          onExport={onExport}
          onSendPrompt={(prompt) => onSend(prompt)}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full relative">
      {chatOpen && (
        <div
          style={studioOpen ? { width: chatSplit.width } : undefined}
          className={cn(
            'flex flex-col min-h-0 bg-surface-sidebar',
            studioOpen
              ? 'shrink-0 max-w-[55%]'
              : 'flex-1 min-w-0',
          )}
        >
          <div className="shrink-0 flex items-center gap-2.5 px-4 py-3 border-b border-white/[0.06]">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/20">
              <GitBranch className="h-4 w-4 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold text-white m-0 truncate">Diagram</h2>
              <p className="text-2xs text-muted-foreground m-0 truncate">{model}</p>
            </div>
            <div className="text-2xs text-muted-foreground tabular-nums">
              {Math.round(contextUsage.percent)}%
            </div>
            {studioOpen ? (
              <>
                <button
                  type="button"
                  onClick={hideChat}
                  title="Hide chat (expand Diagram Studio)"
                  className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={hideStudio}
                  title="Hide Diagram Studio (expand chat)"
                  className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
                >
                  <PanelRightClose className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setStudioOpen(true)}
                title="Show Diagram Studio"
                className="flex items-center gap-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/25 px-2.5 py-1.5 text-xs font-medium text-indigo-200 border border-indigo-400/25 cursor-pointer transition"
              >
                <PanelRightOpen className="h-3.5 w-3.5" />
                <span>Studio</span>
              </button>
            )}
          </div>

          <ChatView
            model={model}
            agentMode={agentMode}
            activeTab="diagram"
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
            activeTab="diagram"
            sessionName={sessionName}
            diagramWorkspaceFolder={diagramWorkspaceFolder ?? undefined}
            processing={processing}
            commands={commands}
            onSend={onSend}
            onInterrupt={onInterrupt}
            onPickWorkspace={onPickWorkspace}
            pickingWorkspace={pickingWorkspace}
          />
        </div>
      )}

      {chatOpen && studioOpen && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize diagram chat and studio"
          title="Drag to resize, double-click to reset"
          onPointerDown={chatSplit.onPointerDown}
          onDoubleClick={chatSplit.onDoubleClick}
          className={cn(
            'group relative z-20 w-1.5 shrink-0 cursor-col-resize select-none bg-white/[0.04] hover:bg-indigo-500/40 transition-colors',
            chatSplit.isResizing && 'bg-indigo-500/60',
          )}
        >
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px] bg-white/[0.08] group-hover:bg-indigo-300/70" />
        </div>
      )}

      {studioOpen && (
        <div className="flex-1 min-w-0 min-h-0">
          <DiagramStudio
            document={diagramDocument}
            processing={processing}
            fullscreen={false}
            chatOpen={chatOpen}
            hasWorkspaceFolder={!!diagramWorkspaceFolder}
            onToggleChat={() => setChatOpen((o) => !o)}
            onHideStudio={hideStudio}
            onToggleFullscreen={() => setFullscreen(true)}
            onPatch={onPatchDiagram}
            onRestoreRevision={onRestoreRevision}
            onExport={onExport}
            onSendPrompt={(prompt) => onSend(prompt)}
          />
        </div>
      )}
    </div>
  );
}
