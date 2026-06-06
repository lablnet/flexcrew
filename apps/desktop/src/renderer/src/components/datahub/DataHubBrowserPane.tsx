import { useDataHubBrowserPanel } from '../../hooks/useDataHubBrowserPanel.js';
import { DataHubBrowserTabs } from './DataHubBrowserTabs.js';
import { DataHubTemplateBuilder } from './DataHubTemplateBuilder.js';
import {
type DataHubBrowserHandle
} from '../../hooks/useDataHubBrowserViewport.js';
import { DataHubRunStatus } from './DataHubRunStatus.js';
import { DataHubRecordsTable } from './DataHubRecordsTable.js';
import { type Ref } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Pause,
  Play,
  X,
  Square,
  Circle,
  Save,
  Globe,
  MousePointer2,
  Monitor,
  Tablet,
  Smartphone,
  ExternalLink,
  Minimize2,
} from 'lucide-react';
import type { BrowserDeviceMode } from '@flexcrew/core/types/datahubBrowser.js';

export type { DataHubBrowserHandle } from '../../hooks/useDataHubBrowserViewport.js';

/** Render the shared browser controls and preview while delegating native geometry synchronization. */
export function DataHubBrowserPane({
  sessionName,
  onCatalogChange,
  onBrowserFocusChange,
  covered = false,
  browserRef,
}: {
  sessionName: string;
  onCatalogChange: () => void;
  onBrowserFocusChange?: (waiting: boolean) => void;
  covered?: boolean;
  browserRef?: Ref<DataHubBrowserHandle>;
}) {
  const {
    state, url, setUrl, error, busy, showPreview, setShowPreview, builderOpen, setBuilderOpen,
    placeholder, prepareRun, perform, control,
  } = useDataHubBrowserPanel({ sessionName, covered, browserRef, onBrowserFocusChange });
  const iconButton =
    'p-1.5 rounded hover:bg-white/10 disabled:opacity-30 text-subtle-muted bg-transparent border-0 cursor-pointer';

  return (
    <section
      className="flex flex-1 min-h-0 flex-col border-t border-white/10"
      aria-label="DataHub browser"
    >
      <div className="flex items-center gap-1 px-2 py-2 shrink-0">
        <Globe className="w-3.5 h-3.5 text-indigo-400" />
        <span className="text-xs font-medium text-white flex-1">Browser</span>
        {state?.open && (
          <>
            {!state.handoff && (
              <button
                className={iconButton}
                title={
                  state.handoff
                    ? 'Continue after sign-in'
                    : state.paused
                      ? 'Resume agent browser control'
                      : 'Pause agent browser control'
                }
                onClick={() => control(state.paused ? 'resume' : 'pause')}
              >
                {state.paused ? (
                  <>
                    <Play size={14} />
                    <span className="ml-1 text-xs">{state.handoff ? 'Continue' : 'Resume'}</span>
                  </>
                ) : (
                  <Pause size={14} />
                )}
              </button>
            )}
            <button
              className={iconButton}
              title={
                state.recording
                  ? 'Stop recording interactions'
                  : 'Record interactions (sensitive fields excluded)'
              }
              onClick={() => control(state.recording ? 'stop-recording' : 'record')}
            >
              <Circle size={14} className={state.recording ? 'text-red-400 fill-red-400' : ''} />
            </button>
            <button
              className={iconButton}
              disabled={!state.recordedTemplates.length || busy || !!state.handoff}
              title="Validate and save recorded flow (requires extraction steps)"
              onClick={() =>
                void perform(async () => {
                  await window.agentApi.saveDataHubRecording(
                    sessionName,
                    state.title || 'Recorded browser flow'
                  );
                  onCatalogChange();
                })
              }
            >
              <Save size={14} />
            </button>
            <button
              className={iconButton}
              title="Build template by selecting elements"
              disabled={busy || !!state.handoff || state.execution?.status === 'running'}
              onClick={() => {
                setShowPreview(false);
                setBuilderOpen(true);
              }}
            >
              <MousePointer2 size={14} className={builderOpen ? 'text-indigo-300' : ''} />
            </button>
            <div className="h-3 w-px bg-white/10 mx-0.5" />
            <div className="flex items-center gap-0.5 bg-white/[0.04] rounded p-0.5" title="Switch device preview">
              <button
                type="button"
                className={`p-1 rounded border-0 cursor-pointer text-xs ${
                  (!state.device || state.device === 'desktop') ? 'bg-indigo-500/30 text-indigo-200' : 'text-subtle-muted bg-transparent hover:text-white'
                }`}
                title="Desktop viewport (1280×800)"
                onClick={() => void window.agentApi.dataHubBrowserDevice?.(sessionName, 'desktop')}
              >
                <Monitor size={13} />
              </button>
              <button
                type="button"
                className={`p-1 rounded border-0 cursor-pointer text-xs ${
                  state.device === 'tablet' ? 'bg-indigo-500/30 text-indigo-200' : 'text-subtle-muted bg-transparent hover:text-white'
                }`}
                title="Tablet viewport (768×1024)"
                onClick={() => void window.agentApi.dataHubBrowserDevice?.(sessionName, 'tablet')}
              >
                <Tablet size={13} />
              </button>
              <button
                type="button"
                className={`p-1 rounded border-0 cursor-pointer text-xs ${
                  state.device === 'mobile' ? 'bg-indigo-500/30 text-indigo-200' : 'text-subtle-muted bg-transparent hover:text-white'
                }`}
                title="Mobile viewport (375×812)"
                onClick={() => void window.agentApi.dataHubBrowserDevice?.(sessionName, 'mobile')}
              >
                <Smartphone size={13} />
              </button>
            </div>
            <button
              className={iconButton}
              title={state.poppedOut ? 'Re-dock browser into panel' : 'Pop out browser to separate window'}
              onClick={() => control(state.poppedOut ? 'dock' : 'popout')}
            >
              {state.poppedOut ? <Minimize2 size={13} /> : <ExternalLink size={13} />}
            </button>
            <button className={iconButton} title="Close browser" onClick={() => control('close')}>
              <X size={14} />
            </button>
          </>
        )}
      </div>
      <DataHubBrowserTabs
        state={state}
        busy={busy}
        onAction={(input) => {
          setShowPreview(false);
          void perform(async () => {
            await prepareRun();
            await window.agentApi.dataHubBrowserTab(sessionName, input);
          });
        }}
      />
      <form
        className="flex items-center gap-1 px-2 pb-2 shrink-0"
        onSubmit={(e) => {
          e.preventDefault();
          setShowPreview(false);
          void perform(() => window.agentApi.dataHubBrowserOpen(sessionName, url));
        }}
      >
        <button
          type="button"
          className={iconButton}
          disabled={!state?.canGoBack}
          title="Back"
          onClick={() => control('back')}
        >
          <ArrowLeft size={13} />
        </button>
        <button
          type="button"
          className={iconButton}
          disabled={!state?.canGoForward}
          title="Forward"
          onClick={() => control('forward')}
        >
          <ArrowRight size={13} />
        </button>
        <button
          type="button"
          className={iconButton}
          disabled={!state?.open}
          title={state?.loading ? 'Stop loading' : 'Reload'}
          onClick={() => control(state?.loading ? 'stop' : 'reload')}
        >
          {state?.loading ? <Square size={12} /> : <RotateCw size={13} />}
        </button>
        <input
          aria-label="Browser URL"
          className="min-w-0 flex-1 rounded border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-white outline-none focus:border-indigo-500"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com"
        />
        <button
          className="rounded bg-indigo-500/20 text-indigo-300 border-0 px-2 py-1.5 text-xs cursor-pointer"
          disabled={busy || !url.trim()}
        >
          Go
        </button>
      </form>
      {state?.open && (
        <p className="text-2xs text-subtle-muted m-0 px-3 pb-2 shrink-0">
          {state.handoff
            ? 'Waiting for you · Run timeout is paused during sign-in'
            : state.paused
              ? state.pauseReason === 'hidden'
                ? 'Paused while the pane was hidden · Resume to continue'
                : state.pauseReason === 'interrupted'
                  ? 'Interrupted · Resume to continue'
                  : 'Manual control · Resume to let the agent interact'
              : 'Agent ready · Clicking inside the page pauses automation'}
          {state.recording ? ' · Recording' : ''}
        </p>
      )}
      {builderOpen && (
        <DataHubTemplateBuilder
          key={`${sessionName}:${state?.activeTabId ?? 'default'}`}
          sessionName={sessionName}
          state={state}
          prepareSelection={prepareRun}
          onCatalogChange={onCatalogChange}
          onClose={() => setBuilderOpen(false)}
        />
      )}
      <DataHubRunStatus state={state} busy={busy} control={control} />
      {(error || state?.error) && (
        <p
          role="alert"
          className="text-xs text-red-300 px-3 pb-2 m-0 max-h-20 overflow-auto shrink-0"
        >
          {error || state?.error}
        </p>
      )}
      {!!state?.preview.length && !state.handoff && !builderOpen && (
        <button
          className="text-left border-0 bg-indigo-500/10 text-indigo-300 px-3 py-1.5 text-xs cursor-pointer shrink-0"
          onClick={() => setShowPreview(!showPreview)}
        >
          {showPreview
            ? 'Return to browser'
            : `Preview extracted rows (${state.preview.length} shown)`}
        </button>
      )}
      <div ref={placeholder} className="relative flex-1 min-h-0 bg-surface-sidebar">
        {showPreview ? (
          <div className="absolute inset-0 overflow-auto p-2">
            <DataHubRecordsTable rows={state?.preview ?? []} compact />
          </div>
        ) : !state?.open ? (
          <div className="flex h-full items-center justify-center text-center px-5 text-xs text-subtle">
            Open a URL here or ask the agent to browse. The page stays open between turns.
          </div>
        ) : null}
      </div>
    </section>
  );
}
