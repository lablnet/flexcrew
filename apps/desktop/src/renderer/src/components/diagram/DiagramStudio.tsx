import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FolderOpen,
  GitBranch,
  Grid,
  History,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  PanelLeftOpen,
  PanelRightClose,
  PenTool,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '@lablnet/ui';
import type {
  DiagramCanvasPatch,
  DiagramDirection,
  DiagramDocument,
  DiagramExportFormat,
  DiagramTheme,
} from '@flexcrew/core/types/diagram.js';
import { useDiagramStudio, type DiagramViewMode } from '../../hooks/useDiagramStudio.js';
import { SideChatLauncher } from '../sideChat/SideChatLauncher.js';
import { DiagramCodeEditor } from './DiagramCodeEditor.js';
import { DiagramHistoryPopover } from './DiagramHistoryPopover.js';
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

const THEMES: Array<{ value: DiagramTheme; label: string }> = [
  { value: 'dark', label: 'Dark Indigo' },
  { value: 'default', label: 'Light Docs' },
  { value: 'neutral', label: 'Neutral' },
  { value: 'forest', label: 'Forest' },
  { value: 'base', label: 'Minimal' },
];

const DIRECTIONS: DiagramDirection[] = ['TD', 'LR', 'BT', 'RL'];

const EXPORT_FORMATS: Array<{ fmt: DiagramExportFormat; label: string }> = [
  { fmt: 'png', label: 'PNG Image (2x)' },
  { fmt: 'svg', label: 'SVG Vector' },
  { fmt: 'pdf', label: 'PDF Document' },
  { fmt: 'mmd', label: 'Mermaid Source' },
];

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
      {/* Top Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.06] bg-surface-sidebar/85 backdrop-blur-sm">
        {/* Left: Chat Restore (when hidden), Workbook title & View Switcher */}
        <div className="flex items-center gap-2 min-w-0">
          {!fullscreen && !chatOpen && onToggleChat && (
            <button
              type="button"
              onClick={onToggleChat}
              title="Show diagram chat"
              className="flex items-center gap-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] px-2 py-1 text-2xs font-medium text-white border border-white/[0.08] cursor-pointer transition shrink-0"
            >
              <PanelLeftOpen className="h-3.5 w-3.5 text-indigo-300" />
              <span>Chat</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 text-indigo-300 min-w-0">
            <GitBranch className="h-4 w-4 shrink-0" />
            <span className="text-xs font-semibold text-white truncate max-w-[160px]">
              {document?.name ?? 'Diagram Studio'}
            </span>
          </div>

          <div className="flex items-center rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-white/[0.06]">
            {(
              [
                { id: 'canvas', label: 'Canvas', Icon: Eye },
                { id: 'split', label: 'Split', Icon: Columns2 },
                { id: 'code', label: 'Code', Icon: Code2 },
              ] as Array<{ id: DiagramViewMode; label: string; Icon: typeof Eye }>
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => studio.setViewMode(id)}
                className={cn(
                  'flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-medium border-0 cursor-pointer transition',
                  studio.viewMode === id
                    ? 'bg-indigo-500/25 text-indigo-200'
                    : 'bg-transparent text-muted-foreground hover:text-white',
                )}
              >
                <Icon className="h-3 w-3" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Right: Style, History, Zoom, Copy & Export */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!fullscreen && <SideChatLauncher />}
          {processing && (
            <span className="text-2xs text-indigo-300 animate-pulse mr-1">Drawing…</span>
          )}

          {/* Theme selector */}
          <select
            aria-label="Diagram theme"
            value={activeTheme}
            onChange={(e) => studio.setTheme(e.target.value as DiagramTheme)}
            className="rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] px-2 py-1 text-2xs text-white outline-none cursor-pointer"
          >
            {THEMES.map((t) => (
              <option key={t.value} value={t.value} className="bg-surface-elevated text-white">
                {t.label}
              </option>
            ))}
          </select>

          {/* Classic / Hand-drawn look toggle */}
          <button
            type="button"
            onClick={() => studio.setLook(activeLook === 'handDrawn' ? 'classic' : 'handDrawn')}
            title={activeLook === 'handDrawn' ? 'Switch to Classic lines' : 'Switch to Hand-Drawn sketch'}
            className={cn(
              'flex items-center gap-1 rounded-lg px-2 py-1 text-2xs font-medium border cursor-pointer transition',
              activeLook === 'handDrawn'
                ? 'bg-indigo-500/20 border-indigo-400/35 text-indigo-200'
                : 'bg-white/[0.03] border-white/[0.06] text-muted-foreground hover:text-white',
            )}
          >
            <PenTool className="h-3 w-3" />
            <span>{activeLook === 'handDrawn' ? 'Sketch' : 'Classic'}</span>
          </button>

          {/* Direction quick-flip (flowcharts) */}
          {studio.canFlipDirection && (
            <div className="hidden xl:flex items-center rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-white/[0.06]">
              {DIRECTIONS.map((dir) => (
                <button
                  key={dir}
                  type="button"
                  onClick={() => studio.setDirection(dir)}
                  title={`Layout ${dir}`}
                  className={cn(
                    'rounded px-1.5 py-0.5 text-3xs font-mono border-0 cursor-pointer transition',
                    activeDirection === dir
                      ? 'bg-indigo-500/25 text-indigo-200 font-semibold'
                      : 'bg-transparent text-muted-foreground hover:text-white',
                  )}
                >
                  {dir}
                </button>
              ))}
            </div>
          )}

          {/* Undo & History */}
          <button
            type="button"
            disabled={!studio.canUndo}
            onClick={studio.undo}
            title="Undo last change"
            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent disabled:opacity-35"
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => studio.setHistoryOpen(!studio.historyOpen)}
              title="Revision history"
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              <History className="h-3.5 w-3.5" />
            </button>
            <DiagramHistoryPopover
              open={studio.historyOpen}
              revisions={studio.activePage?.revisions ?? []}
              onClose={() => studio.setHistoryOpen(false)}
              onRestore={studio.restoreRevision}
            />
          </div>

          {/* Canvas zoom & background */}
          {studio.viewMode !== 'code' && (
            <>
              <div className="h-4 w-[1px] bg-white/[0.08] mx-0.5" />
              <button
                type="button"
                onClick={studio.cycleBgStyle}
                title={`Background: ${studio.bgStyle}`}
                className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
              >
                <Grid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={studio.zoomOut}
                title="Zoom out (Ctrl + scroll down)"
                className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <span className="text-2xs text-muted-foreground tabular-nums w-9 text-center">
                {Math.round(studio.scale * 100)}%
              </span>
              <button
                type="button"
                onClick={studio.zoomIn}
                title="Zoom in (Ctrl + scroll up)"
                className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={studio.resetView}
                title="Reset pan and zoom"
                className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </>
          )}

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              title={fullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              {fullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}

          {!fullscreen && onHideStudio && (
            <button
              type="button"
              onClick={onHideStudio}
              title="Hide Diagram Studio (expand chat)"
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              <PanelRightClose className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            disabled={!hasSource}
            onClick={() => void studio.copyCode()}
            title="Copy Mermaid source"
            className="flex items-center gap-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] px-2 py-1 text-2xs text-subtle-light hover:text-white border border-white/[0.06] cursor-pointer transition disabled:opacity-40"
          >
            {studio.copiedKind === 'code' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            <span>MMD</span>
          </button>

          <button
            type="button"
            disabled={!hasSource || !!studio.renderError}
            onClick={() => void studio.copyPng()}
            title="Copy high-DPI PNG image"
            className="flex items-center gap-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] px-2 py-1 text-2xs text-subtle-light hover:text-white border border-white/[0.06] cursor-pointer transition disabled:opacity-40"
          >
            {studio.copiedKind === 'png' ? <Check className="h-3 w-3 text-emerald-400" /> : <ImageIcon className="h-3 w-3" />}
            <span>PNG</span>
          </button>

          <div className="relative">
            <button
              type="button"
              disabled={!hasSource || !!studio.exportingFormat}
              onClick={() => studio.setExportOpen(!studio.exportOpen)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white text-xs font-medium border-0 cursor-pointer transition disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{studio.exportingFormat ? `Exporting ${studio.exportingFormat.toUpperCase()}…` : 'Export'}</span>
              <ChevronDown className="h-3 w-3 opacity-80" />
            </button>

            {studio.exportOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => studio.setExportOpen(false)} />
                <div className="absolute right-0 top-full mt-1 z-50 min-w-[175px] rounded-xl bg-surface-input border border-white/[0.08] shadow-xl py-1">
                  {EXPORT_FORMATS.map(({ fmt, label }) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void studio.exportAs(fmt)}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-subtle-light hover:bg-white/[0.06] hover:text-white border-0 cursor-pointer bg-transparent"
                    >
                      <span className="uppercase font-bold text-indigo-300 w-9">{fmt}</span>
                      <span className="text-muted-foreground">{label}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Multi-Page Workbook Tabs */}
      <div className="shrink-0 flex items-center gap-1 px-3 py-1.5 border-b border-white/[0.06] bg-surface-sidebar/60 overflow-x-auto">
        {studio.pages.map((page) => {
          const active = page.id === studio.activePage?.id;
          const renaming = studio.renamingPageId === page.id;
          return (
            <div
              key={page.id}
              className={cn(
                'group flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-2xs font-medium transition shrink-0',
                active
                  ? 'bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30'
                  : 'text-muted-foreground hover:text-white hover:bg-white/[0.04]',
              )}
            >
              {renaming ? (
                <input
                  type="text"
                  autoFocus
                  value={studio.renameValue}
                  onChange={(e) => studio.setRenameValue(e.target.value)}
                  onBlur={studio.commitRenamePage}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') studio.commitRenamePage();
                    if (e.key === 'Escape') studio.cancelRenamePage();
                  }}
                  className="w-28 bg-surface-input border border-indigo-400/50 rounded px-1.5 py-0.5 text-2xs text-white outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => studio.selectPage(page.id)}
                  onDoubleClick={() => studio.startRenamePage(page)}
                  title="Click to switch, double-click to rename"
                  className="bg-transparent border-0 p-0 text-inherit font-inherit cursor-pointer truncate max-w-[150px]"
                >
                  {page.name}
                </button>
              )}
              {studio.pages.length > 1 && (
                <button
                  type="button"
                  onClick={() => studio.removePage(page.id)}
                  title="Delete page"
                  className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white/[0.1] text-subtle hover:text-rose-300 bg-transparent border-0 cursor-pointer transition"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={studio.addPage}
          title="Add diagram page"
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-2xs text-muted-foreground hover:text-white hover:bg-white/[0.05] bg-transparent border-0 cursor-pointer shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Page</span>
        </button>

        {studio.activePage && (
          <button
            type="button"
            onClick={studio.duplicatePage}
            title="Duplicate active page"
            className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-2xs text-subtle hover:text-white hover:bg-white/[0.05] bg-transparent border-0 cursor-pointer shrink-0"
          >
            <Copy className="h-3 w-3" />
            <span>Duplicate</span>
          </button>
        )}
      </div>

      {/* Main Split Body */}
      <div className="flex flex-1 min-h-0 min-w-0">
        {studio.viewMode !== 'canvas' && (
          <div
            className={cn(
              'min-h-0 min-w-0',
              studio.viewMode === 'split'
                ? 'w-[min(430px,42%)] shrink-0 border-r border-white/[0.06]'
                : 'flex-1',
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

      {/* Export Result Toast */}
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
