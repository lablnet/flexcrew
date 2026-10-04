import { PageHeader } from '@flexcrew/ui';
import { useState, useEffect } from 'react';
import { Palette, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { DesignCanvasPatch, DesignDocument, DesignExportFormat } from '@flexcrew/core/types/design.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { ChatMessage, MessageAttachment, SkillInfo, SlashCommandInfo } from '../../../shared/types.js';
import type { WorkspaceTab } from '../lib/workspacePicker.js';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import { ChatView } from '../components/chat/ChatView.js';
import { InputBar } from '../components/chat/InputBar.js';
import { DesignCanvas } from '../components/design/DesignCanvas.js';
import { DesignHandoffBanner } from '../components/design/DesignHandoffBanner.js';
import { useDesignHandoff } from '../hooks/useDesignHandoff.js';
import { useResizablePanel } from '../hooks/useResizablePanel.js';

const MIN_CHAT_WIDTH = 300;
const MIN_CANVAS_WIDTH = 360;

/** Chat may grow until the canvas would drop below its minimum (rail and sidebar take ~340px). */
function maxChatWidth(): number {
  return Math.max(MIN_CHAT_WIDTH, window.innerWidth - MIN_CANVAS_WIDTH - 340);
}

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
  skills?: SkillInfo[];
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
  skills,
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
  const handoff = useDesignHandoff(designDocument, processing);
  const chatPanel = useResizablePanel({
    storageKey: 'flexcrew.design.chatWidth.v1',
    defaultSize: 380,
    min: MIN_CHAT_WIDTH,
    max: maxChatWidth,
    axis: 'x',
    direction: 1,
  });
  const codeIt = { busy: handoff.busy, disabledReason: handoff.blockedReason, onClick: () => void handoff.codeIt() };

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
      <div data-covers-app className="fixed inset-0 z-50 bg-surface-canvas">
        <DesignCanvas
          document={designDocument}
          processing={processing}
          fullscreen
          onToggleFullscreen={() => setFullscreen(false)}
          onExport={onExport}
          onPatch={onPatchCanvas}
          codeIt={codeIt}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full relative">
      {chatOpen ? (
        <div style={{ width: chatPanel.size }} className="relative flex shrink-0 flex-col min-h-0 border-r border-white/[0.06] bg-surface-sidebar">
          <div
            {...chatPanel.handleProps}
            aria-label="Resize design chat"
            title="Drag to resize chat · Double-click to maximize"
            className={cn(
              'absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize touch-none outline-none transition-colors',
              'hover:bg-brand/40 focus-visible:bg-brand/40',
              chatPanel.resizing && 'bg-brand/50',
            )}
          />
          <PageHeader
            variant="pane"
            icon={Palette}
            title="Design"
            subtitle={model}
            actions={
              <>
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
              </>
            }
          />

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

          {!processing && !handoff.blockedReason && (
            <DesignHandoffBanner
              summary={handoff.summary}
              busy={handoff.busy}
              disabledReason={handoff.blockedReason}
              error={handoff.error}
              onCodeIt={codeIt.onClick}
              onDismissError={handoff.clearError}
            />
          )}

          <InputBar
            agentMode={agentMode}
            activeTab="design"
            sessionName={sessionName}
            designWorkspaceFolder={designWorkspaceFolder ?? undefined}
            processing={processing}
            commands={commands}
            skills={skills}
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
          codeIt={codeIt}
        />
      </div>
    </div>
  );
}
