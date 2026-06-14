import { useDataHubSchedules } from '../hooks/useDataHubSchedules.js';
import { DataHubScheduleDialog } from '../components/datahub/DataHubScheduleDialog.js';
import { DataHubAlertsDialog } from '../components/datahub/DataHubAlertsDialog.js';
import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';
import { DataHubSidebar } from '../components/datahub/DataHubSidebar.js';
import { DataHubCatalog } from '../components/datahub/DataHubCatalog.js';
import {
  DataHubDeleteDialog,
  type DataHubDeleteTarget,
} from '../components/datahub/DataHubDeleteDialog.js';
import { useDataHubCatalog } from '../hooks/useDataHubCatalog.js';
import { useDataHubWorkflow } from '../hooks/useDataHubWorkflow.js';
import { templateRepairPrompt } from '../lib/datahubPrompts.js';
import { useEffect, useState, useRef } from 'react';
import { Database } from 'lucide-react';
import type { ChatMessage, MessageAttachment, SkillInfo, SlashCommandInfo } from '../../../shared/types.js';
import type { ContextUsage } from '@flexcrew/core/types/core.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { ChatView } from '../components/chat/ChatView.js';
import { DataHubInspector, type DataHubSelection } from '../components/datahub/DataHubInspector.js';
import { type DataHubBrowserHandle } from '../components/datahub/DataHubBrowserPane.js';
import { InputBar } from '../components/chat/InputBar.js';
import { SideChatLauncher, useSideChatBusy } from '../components/sideChat/SideChatLauncher.js';

interface DataHubPageProps {
  browserCovered?: boolean;
  sessionName: string;
  model: string;
  agentMode: AgentMode;
  contextUsage: ContextUsage;
  messages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  commands: SlashCommandInfo[];
  skills?: SkillInfo[];
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt: () => void;
}

/** Compose chat, workflow controls, and catalog/browser panels for one DataHub session. */
export function DataHubPage({
  browserCovered,
  sessionName,
  model,
  agentMode,
  contextUsage,
  messages,
  streamText,
  processing,
  status,
  error,
  commands,
  skills,
  onSend,
  onInterrupt,
}: DataHubPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const browserRef = useRef<DataHubBrowserHandle>(null);
  const sideBusy = useSideChatBusy();
  const catalog = useDataHubCatalog(processing || sideBusy);
  const schedules = useDataHubSchedules();
  const [scheduleTarget, setScheduleTarget] = useState<ExtractionTemplate | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const workflow = useDataHubWorkflow({
    sessionName,
    processing: processing || sideBusy,
    browserRef,
    onSend,
    loadData: catalog.loadData,
    setCatalogError: catalog.setCatalogError,
  });
  const { prepareBrowser } = workflow;
  useEffect(() => {
    if (sideBusy) void prepareBrowser().catch(error => catalog.setCatalogError(String(error)));
  }, [sideBusy, prepareBrowser, catalog.setCatalogError]);
  const [selection, setSelection] = useState<DataHubSelection | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DataHubDeleteTarget | null>(null);

  /** Route Stop to the active saved run or the agent turn, reporting rejected stale-session actions. */
  const interrupt = () => {
    if (workflow.running)
      void window.agentApi
        .dataHubBrowserControl(sessionName, 'cancel-run')
        .catch((cause) => catalog.setCatalogError(String(cause)));
    else onInterrupt();
  };

  /** Close deleted inspectors/results only after the confirmed deletion succeeds. */
  const onDeleted = (target: DataHubDeleteTarget) => {
    if (selection?.id === target.id) setSelection(null);
    if (target.kind === 'dataset' && workflow.runResult?.datasetId === target.id)
      workflow.setRunResult(null);
    setDeleteTarget(null);
    void catalog.loadData();
  };

  return (
    <div ref={containerRef} className="flex h-full min-h-0 w-full relative">
      {/* Left Chat Area (Specialized in web research and data extraction) */}
      <div className="flex flex-1 min-w-0 flex-col bg-surface-sidebar">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-5 py-3.5 bg-surface-sidebar">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center ring-1 ring-indigo-500/20 shadow-sm">
              <Database className="h-4 w-4 text-indigo-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-semibold text-white m-0">DataHub Studio</h1>
              </div>
              <p className="text-2xs text-subtle m-0">
                Web research · Reusable templates · Excel & CSV exports
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-subtle">
            <SideChatLauncher />
            <button type="button" onClick={() => setAlertsOpen(true)} className="text-indigo-300">
              Alerts ({schedules.unreadCount})
            </button>
            <span className="tabular-nums">{Math.round(contextUsage.percent)}% tokens</span>
            <span className="text-subtle-dim">|</span>
            <span className="truncate max-w-[150px]">{model}</span>
          </div>
        </div>

        {/* Chat / Messages View */}
        <ChatView
          model={model}
          activeTab="datahub"
          sessionName={sessionName}
          agentMode={agentMode}
          messages={messages}
          streamText={streamText}
          processing={processing || !!workflow.running}
          status={workflow.running ? 'Running saved template…' : status}
          error={error}
          onSend={(text, attachments) => void workflow.sendWithBrowser(text, attachments)}
          onInterrupt={interrupt}
        />

        {/* Input Bar */}
        <InputBar
          onSend={(text, attachments) => void workflow.sendWithBrowser(text, attachments)}
          onInterrupt={interrupt}
          processing={processing || !!workflow.running}
          commands={commands}
          skills={skills}
          activeTab="datahub"
          sessionName={sessionName}
          agentMode={agentMode}
        />
      </div>

      <DataHubSidebar
        containerRef={containerRef}
        browserRef={browserRef}
        sessionName={sessionName}
        covered={
          !!browserCovered || !!selection || !!deleteTarget || !!scheduleTarget || alertsOpen
        }
        onCatalogChange={() => void catalog.loadData()}
        catalog={
          <DataHubCatalog
            {...catalog}
            reload={catalog.loadData}
            processing={processing}
            running={workflow.running}
            browserCovered={browserCovered}
            onSchedule={setScheduleTarget}
            schedules={schedules.schedules}
            onSelect={setSelection}
            onDelete={setDeleteTarget}
            onExport={(id, format) => void catalog.handleExport(id, format)}
            onRun={(template) => void workflow.handleRunTemplate(template)}
          />
        }
        status={
          <>
            {catalog.exportPath && (
              <p role="status" className="px-3 py-2 text-xs text-indigo-300">
                Exported to {catalog.exportPath}
              </p>
            )}
            {workflow.running && (
              <p role="status" className="px-3 py-2 text-xs text-indigo-300">
                Running template… progress appears in the browser below.
              </p>
            )}
            {workflow.runResult && (
              <div role="status" className="px-3 py-2 text-xs text-indigo-300">
                {workflow.runResult.summary} ({(workflow.runResult.durationMs / 1000).toFixed(1)}s){' '}
                <button
                  type="button"
                  onClick={() =>
                    setSelection({ kind: 'dataset', id: workflow.runResult!.datasetId })
                  }
                  className="ml-2 text-indigo-200 underline bg-transparent border-0 cursor-pointer"
                >
                  Open results
                </button>
              </div>
            )}
            {workflow.runError && (
              <div role="alert" className="px-3 py-2 text-xs text-red-300">
                {workflow.runError}
                {workflow.failedTemplate && (
                  <button
                    type="button"
                    disabled={processing || !!workflow.running}
                    onClick={() => void workflow.handleRunTemplate(workflow.failedTemplate!)}
                    className="ml-2 rounded bg-white/10 text-white px-2 py-1 border-0 cursor-pointer"
                  >
                    Retry run
                  </button>
                )}
                {workflow.failedTemplate && (
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() =>
                      void workflow.sendWithBrowser(templateRepairPrompt(workflow.failedTemplate!))
                    }
                    className="ml-2 rounded bg-indigo-500/20 text-indigo-300 px-2 py-1 border-0 cursor-pointer"
                  >
                    Propose repair with agent
                  </button>
                )}
              </div>
            )}
          </>
        }
      />
      {scheduleTarget && (
        <DataHubScheduleDialog
          key={scheduleTarget.id}
          template={scheduleTarget}
          schedule={schedules.schedules.find((s) => s.templateId === scheduleTarget.id)}
          pending={schedules.pendingIds.some(
            (id) => schedules.schedules.find((s) => s.id === id)?.templateId === scheduleTarget.id
          )}
          sessionName={sessionName}
          onClose={() => setScheduleTarget(null)}
        />
      )}
      {alertsOpen && (
        <DataHubAlertsDialog
          alerts={schedules.alerts}
          error={schedules.error}
          sessionName={sessionName}
          onClose={() => setAlertsOpen(false)}
        />
      )}
      {deleteTarget && (
        <DataHubDeleteDialog
          target={deleteTarget}
          sessionName={sessionName}
          onClose={() => setDeleteTarget(null)}
          onDeleted={onDeleted}
        />
      )}
      {selection && (
        <DataHubInspector
          key={selection.kind + selection.id}
          selection={selection}
          sessionName={sessionName}
          onCatalogChange={() => void catalog.loadData()}
          onClose={() => setSelection(null)}
        />
      )}
    </div>
  );
}
