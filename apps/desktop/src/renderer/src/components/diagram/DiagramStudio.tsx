import { AlertTriangle, CheckCircle2, ExternalLink, FolderOpen, X } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type {
  DiagramCanvasPatch,
  DiagramDocument,
  DiagramExportFormat,
} from '@flexcrew/core/types/diagram.js';
import { useDiagramStudio } from '../../hooks/useDiagramStudio.js';
import { DiagramCodeEditor } from './DiagramCodeEditor.js';
import { DiagramPageTabs } from './DiagramPageTabs.js';
import { DiagramToolbar } from './DiagramToolbar.js';
import { DiagramViewport } from './DiagramViewport.js';

interface DiagramStudioProps {
  document: DiagramDocument | null | undefined;
  processing?: boolean;
  fullscreen?: boolean;
  chatOpen?: boolean;
  hasWorkspaceFolder?: boolean;
  onToggleChat?: () => void;
  onHideStudio?: () => void;
  onToggleFullscreen?: () => void;
  onPatch: (patch: DiagramCanvasPatch) => void | Promise<unknown>;
  onRestoreRevision: (pageId: string | undefined, revisionId: string) => void | Promise<unknown>;
  onExport: (
    format: DiagramExportFormat,
    options?: { pageId?: string; svgMarkup?: string; background?: string; scale?: number },
  ) => Promise<string | null>;
  onSendPrompt?: (text: string) => void;
}

export function DiagramStudio({
  document,
  processing = false,
  fullscreen = false,
  chatOpen = true,
  hasWorkspaceFolder = false,
  onToggleChat,
  onHideStudio,
  onToggleFullscreen,
  onPatch,
  onRestoreRevision,
  onExport,
  onSendPrompt,
}: DiagramStudioProps) {
  const studio = useDiagramStudio({
    document,
    processing,
    onPatch,
    onRestoreRevision,
    onExport,
    onSendPrompt,
  });

  const activeTheme = studio.activePage?.theme ?? 'dark';
  const activeLook = studio.activePage?.look ?? 'classic';
  const activeDirection = studio.activePage?.direction ?? 'TD';
  const hasSource = studio.draftSource.trim().length > 0;

  return (
    <div className="relative flex flex-col h-full min-h-0 bg-surface-canvas">
      <DiagramToolbar
        documentName={document?.name}
        viewMode={studio.viewMode}
        onViewModeChange={studio.setViewMode}
        fullscreen={fullscreen}
        chatOpen={chatOpen}
        onToggleChat={onToggleChat}
        onHideStudio={onHideStudio}
        onToggleFullscreen={onToggleFullscreen}
        processing={processing}
        activeTheme={activeTheme}
        onThemeChange={studio.setTheme}
        activeLook={activeLook}
        onLookToggle={() => studio.setLook(activeLook === 'handDrawn' ? 'classic' : 'handDrawn')}
        activeDirection={activeDirection}
        canFlipDirection={studio.canFlipDirection}
        onDirectionChange={studio.setDirection}
        canUndo={studio.canUndo}
        onUndo={studio.undo}
        historyOpen={studio.historyOpen}
        onToggleHistory={() => studio.setHistoryOpen(!studio.historyOpen)}
        onCloseHistory={() => studio.setHistoryOpen(false)}
        revisions={studio.activePage?.revisions ?? []}
        onRestoreRevision={studio.restoreRevision}
        bgStyle={studio.bgStyle}
        onCycleBgStyle={studio.cycleBgStyle}
        scale={studio.scale}
        onZoomOut={studio.zoomOut}
        onZoomIn={studio.zoomIn}
        onResetView={studio.resetView}
        hasSource={hasSource}
        hasRenderError={Boolean(studio.renderError)}
        copiedKind={studio.copiedKind}
        onCopyCode={() => void studio.copyCode()}
        onCopyPng={() => void studio.copyPng()}
        exportOpen={studio.exportOpen}
        exportingFormat={studio.exportingFormat}
        onToggleExport={() => studio.setExportOpen(!studio.exportOpen)}
        onCloseExport={() => studio.setExportOpen(false)}
        onExportFormat={(fmt) => void studio.exportAs(fmt)}
      />

      <DiagramPageTabs
        pages={studio.pages}
        activePage={studio.activePage}
        renamingPageId={studio.renamingPageId}
        renameValue={studio.renameValue}
        onRenameValueChange={studio.setRenameValue}
        onSelectPage={studio.selectPage}
        onStartRename={studio.startRenamePage}
        onCommitRename={studio.commitRenamePage}
        onCancelRename={studio.cancelRenamePage}
        onRemovePage={studio.removePage}
        onAddPage={studio.addPage}
        onDuplicatePage={studio.duplicatePage}
      />

      <div className="relative z-0 flex flex-1 min-h-0 min-w-0">
        {studio.viewMode !== 'canvas' && (
          <div
            style={studio.viewMode === 'split' ? { width: studio.codeSplit.width } : undefined}
            className={cn(
              'min-h-0',
              studio.viewMode === 'split'
                ? 'shrink-0 min-w-[220px] max-w-[75%]'
                : 'flex-1 min-w-0',
            )}
          >
            <DiagramCodeEditor
              source={studio.draftSource}
              diagramType={studio.activePage?.diagramType ?? 'other'}
              validationIssues={studio.validationIssues}
              renderError={studio.renderError}
              focusLine={studio.focusLine}
              onChange={studio.updateSource}
            />
          </div>
        )}

        {studio.viewMode === 'split' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize code editor and diagram canvas"
            title="Drag to resize, double-click to reset"
            onPointerDown={studio.codeSplit.onPointerDown}
            onDoubleClick={studio.codeSplit.onDoubleClick}
            className={cn(
              'group relative z-20 w-1.5 shrink-0 cursor-col-resize select-none bg-white/[0.04] hover:bg-indigo-500/40 transition-colors',
              studio.codeSplit.isResizing && 'bg-indigo-500/60',
            )}
          >
            <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[1px] bg-white/[0.08] group-hover:bg-indigo-300/70" />
          </div>
        )}

        {studio.viewMode !== 'code' && (
          <DiagramViewport
            source={studio.draftSource}
            svg={studio.svgToShow}
            theme={activeTheme}
            scale={studio.scale}
            pan={studio.pan}
            isPanning={studio.isPanning}
            bgStyle={studio.bgStyle}
            renderError={studio.renderError}
            showingStaleFallback={studio.showingStaleFallback}
            selectedNode={studio.selectedNode}
            hasWorkspaceFolder={hasWorkspaceFolder}
            processing={processing}
            viewportRef={studio.setViewportEl}
            onPointerDown={studio.handleViewportPointerDown}
            onPointerMove={studio.handleViewportPointerMove}
            onPointerUp={studio.handleViewportPointerUp}
            onFixWithAi={studio.fixWithAi}
            onDismissNode={() => studio.setSelectedNode(null)}
            onAskAboutNode={studio.askAboutNode}
            onApplyBlueprint={studio.applyBlueprint}
            onSendPrompt={onSendPrompt}
          />
        )}
      </div>

      {studio.exportNotice && (
        <div
          role={studio.exportNotice.error ? 'alert' : 'status'}
          className={cn(
            'absolute bottom-4 right-4 z-40 flex items-center gap-3 rounded-xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md max-w-md',
            studio.exportNotice.error
              ? 'border-red-500/35 bg-red-950/90 text-red-100'
              : 'border-emerald-500/35 bg-surface-elevated/95 text-white',
          )}
        >
          {studio.exportNotice.error ? (
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}

          <div className="min-w-0 flex-1">
            <p className="m-0 text-xs font-semibold truncate">
              {studio.exportNotice.error
                ? `${studio.exportNotice.format} export failed`
                : `Exported ${studio.exportNotice.format}`}
            </p>
            <p
              className="m-0 mt-0.5 text-2xs text-subtle truncate"
              title={studio.exportNotice.error || studio.exportNotice.filePath}
            >
              {studio.exportNotice.error || studio.exportNotice.fileName}
            </p>
          </div>

          {studio.exportNotice.filePath && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={studio.openExportedFile}
                className="flex items-center gap-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 px-2 py-1 text-2xs font-medium text-indigo-200 border border-indigo-400/25 cursor-pointer transition"
              >
                <ExternalLink className="h-3 w-3" />
                Open
              </button>
              <button
                type="button"
                onClick={studio.revealExportedFile}
                className="flex items-center gap-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] px-2 py-1 text-2xs font-medium text-white border border-white/[0.08] cursor-pointer transition"
              >
                <FolderOpen className="h-3 w-3" />
                Reveal
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={studio.dismissExportNotice}
            aria-label="Dismiss notification"
            className="p-1 rounded-md text-subtle hover:text-white hover:bg-white/[0.08] bg-transparent border-0 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
