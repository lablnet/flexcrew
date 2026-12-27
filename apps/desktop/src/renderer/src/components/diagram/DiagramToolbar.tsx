import {
  Check,
  ChevronDown,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  GitBranch,
  Grid,
  History,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  PanelLeftOpen,
  PanelRightClose,
  PenTool,
  RotateCcw,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '@lablnet/ui';
import type {
  DiagramDirection,
  DiagramExportFormat,
  DiagramLook,
  DiagramRevision,
  DiagramTheme,
} from '@flexcrew/core/types/diagram.js';
import type { DiagramBackgroundStyle, DiagramViewMode } from '../../hooks/useDiagramStudio.js';
import { SideChatLauncher } from '../sideChat/SideChatLauncher.js';
import { DiagramHistoryPopover } from './DiagramHistoryPopover.js';

interface DiagramToolbarProps {
  documentName?: string;
  viewMode: DiagramViewMode;
  onViewModeChange: (mode: DiagramViewMode) => void;
  fullscreen: boolean;
  chatOpen: boolean;
  onToggleChat?: () => void;
  onHideStudio?: () => void;
  onToggleFullscreen?: () => void;
  processing: boolean;
  activeTheme: DiagramTheme;
  onThemeChange: (theme: DiagramTheme) => void;
  activeLook: DiagramLook;
  onLookToggle: () => void;
  activeDirection: DiagramDirection;
  canFlipDirection: boolean;
  onDirectionChange: (direction: DiagramDirection) => void;
  canUndo: boolean;
  onUndo: () => void;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onCloseHistory: () => void;
  revisions: DiagramRevision[];
  onRestoreRevision: (revisionId: string) => void;
  bgStyle: DiagramBackgroundStyle;
  onCycleBgStyle: () => void;
  scale: number;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetView: () => void;
  hasSource: boolean;
  hasRenderError: boolean;
  copiedKind: 'code' | 'png' | null;
  onCopyCode: () => void;
  onCopyPng: () => void;
  exportOpen: boolean;
  exportingFormat: DiagramExportFormat | null;
  onToggleExport: () => void;
  onCloseExport: () => void;
  onExportFormat: (format: DiagramExportFormat) => void;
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

export function DiagramToolbar({
  documentName,
  viewMode,
  onViewModeChange,
  fullscreen,
  chatOpen,
  onToggleChat,
  onHideStudio,
  onToggleFullscreen,
  processing,
  activeTheme,
  onThemeChange,
  activeLook,
  onLookToggle,
  activeDirection,
  canFlipDirection,
  onDirectionChange,
  canUndo,
  onUndo,
  historyOpen,
  onToggleHistory,
  onCloseHistory,
  revisions,
  onRestoreRevision,
  bgStyle,
  onCycleBgStyle,
  scale,
  onZoomOut,
  onZoomIn,
  onResetView,
  hasSource,
  hasRenderError,
  copiedKind,
  onCopyCode,
  onCopyPng,
  exportOpen,
  exportingFormat,
  onToggleExport,
  onCloseExport,
  onExportFormat,
}: DiagramToolbarProps) {
  return (
    <div className="pane-header relative z-30 shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-white/[0.06] bg-surface-sidebar/95 backdrop-blur-sm">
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
            {documentName ?? 'Diagram Studio'}
          </span>
        </div>

        <div className="flex shrink-0 items-center rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-white/[0.06]">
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
              onClick={() => onViewModeChange(id)}
              aria-label={label}
              title={label}
              className={cn(
                'flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-medium border-0 cursor-pointer transition',
                viewMode === id
                  ? 'bg-indigo-500/25 text-indigo-200'
                  : 'bg-transparent text-muted-foreground hover:text-white',
              )}
            >
              <Icon className="h-3 w-3" />
              <span className="pane-header-label">{label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {!fullscreen && <SideChatLauncher />}
        {processing && (
          <span className="text-2xs text-indigo-300 animate-pulse mr-1">Drawing…</span>
        )}

        <select
          aria-label="Diagram theme"
          value={activeTheme}
          onChange={(e) => onThemeChange(e.target.value as DiagramTheme)}
          className="rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] px-2 py-1 text-2xs text-white outline-none cursor-pointer"
        >
          {THEMES.map((t) => (
            <option key={t.value} value={t.value} className="bg-surface-elevated text-white">
              {t.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={onLookToggle}
          aria-label={activeLook === 'handDrawn' ? 'Switch to Classic lines' : 'Switch to Hand-Drawn sketch'}
          title={activeLook === 'handDrawn' ? 'Switch to Classic lines' : 'Switch to Hand-Drawn sketch'}
          className={cn(
            'flex items-center gap-1 rounded-lg px-2 py-1 text-2xs font-medium border cursor-pointer transition',
            activeLook === 'handDrawn'
              ? 'bg-indigo-500/20 border-indigo-400/35 text-indigo-200'
              : 'bg-white/[0.03] border-white/[0.06] text-muted-foreground hover:text-white',
          )}
        >
          <PenTool className="h-3 w-3" />
          <span className="pane-header-label">{activeLook === 'handDrawn' ? 'Sketch' : 'Classic'}</span>
        </button>

        {canFlipDirection && (
          <div className="hidden xl:flex items-center rounded-lg bg-white/[0.04] p-0.5 ring-1 ring-white/[0.06]">
            {DIRECTIONS.map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => onDirectionChange(dir)}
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

        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo last change"
          className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent disabled:opacity-35"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={onToggleHistory}
            title="Revision history"
            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
          >
            <History className="h-3.5 w-3.5" />
          </button>
          <DiagramHistoryPopover
            open={historyOpen}
            revisions={revisions}
            onClose={onCloseHistory}
            onRestore={onRestoreRevision}
          />
        </div>

        {viewMode !== 'code' && (
          <>
            <div className="h-4 w-[1px] bg-white/[0.08] mx-0.5" />
            <button
              type="button"
              onClick={onCycleBgStyle}
              title={`Background: ${bgStyle}`}
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              <Grid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onZoomOut}
              title="Zoom out (Ctrl + scroll down)"
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="text-2xs text-muted-foreground tabular-nums w-9 text-center">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={onZoomIn}
              title="Zoom in (Ctrl + scroll up)"
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onResetView}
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
          onClick={onCopyCode}
          aria-label="Copy Mermaid source"
          title="Copy Mermaid source"
          className="flex items-center gap-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] px-2 py-1 text-2xs text-subtle-light hover:text-white border border-white/[0.06] cursor-pointer transition disabled:opacity-40"
        >
          {copiedKind === 'code' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span className="pane-header-label">MMD</span>
        </button>

        <button
          type="button"
          disabled={!hasSource || hasRenderError}
          onClick={onCopyPng}
          aria-label="Copy high-DPI PNG image"
          title="Copy high-DPI PNG image"
          className="flex items-center gap-1 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] px-2 py-1 text-2xs text-subtle-light hover:text-white border border-white/[0.06] cursor-pointer transition disabled:opacity-40"
        >
          {copiedKind === 'png' ? <Check className="h-3 w-3 text-emerald-400" /> : <ImageIcon className="h-3 w-3" />}
          <span className="pane-header-label">PNG</span>
        </button>

        <div className="relative">
          <button
            type="button"
            disabled={!hasSource || !!exportingFormat}
            onClick={onToggleExport}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-brand-on text-xs font-medium border-0 cursor-pointer transition disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exportingFormat ? `Exporting ${exportingFormat.toUpperCase()}…` : 'Export'}</span>
            <ChevronDown className="h-3 w-3 opacity-80" />
          </button>

          {exportOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={onCloseExport} />
              <div className="absolute right-0 top-full mt-1 z-50 min-w-[180px] rounded-xl bg-surface-menu border border-white/[0.12] shadow-2xl py-1">
                {EXPORT_FORMATS.map(({ fmt, label }) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => onExportFormat(fmt)}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white border-0 cursor-pointer bg-transparent"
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
  );
}
