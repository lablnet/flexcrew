import type { PointerEvent as ReactPointerEvent } from 'react';
import { AlertTriangle, Expand, Info, Sparkles, Wand2, X } from 'lucide-react';
import type { DiagramTheme } from '@flexcrew/core/types/diagram.js';
import type { DiagramBackgroundStyle } from '../../hooks/useDiagramStudio.js';
import type { ClickedDiagramNode, MermaidRenderErrorInfo } from '../../lib/mermaidRender.js';
import type { DiagramBlueprint } from '../../lib/diagramTemplates.js';
import { DiagramEmptyState } from './DiagramEmptyState.js';
import { MermaidSvg } from './MermaidSvg.js';

interface DiagramViewportProps {
  source: string;
  svg: string;
  theme: DiagramTheme;
  scale: number;
  pan: { x: number; y: number };
  isPanning: boolean;
  bgStyle: DiagramBackgroundStyle;
  renderError: MermaidRenderErrorInfo | null;
  showingStaleFallback: boolean;
  selectedNode: ClickedDiagramNode | null;
  hasWorkspaceFolder: boolean;
  processing?: boolean;
  viewportRef: (el: HTMLDivElement | null) => void;
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => void;
  onFixWithAi: () => void;
  onDismissNode: () => void;
  onAskAboutNode: (action: 'expand' | 'explain' | 'edit') => void;
  onApplyBlueprint: (blueprint: DiagramBlueprint) => void;
  onSendPrompt?: (prompt: string) => void;
}

function viewportBackgroundStyle(bgStyle: DiagramBackgroundStyle, theme: DiagramTheme) {
  const isLightTheme = theme !== 'dark';
  const baseBg = isLightTheme ? '#f8fafc' : '#0f1016';
  if (bgStyle === 'dots') {
    const dot = isLightTheme ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.08)';
    return {
      backgroundColor: baseBg,
      backgroundImage: `radial-gradient(circle, ${dot} 1px, transparent 1px)`,
      backgroundSize: '20px 20px',
    };
  }
  if (bgStyle === 'grid') {
    const line = isLightTheme ? 'rgba(15, 23, 42, 0.07)' : 'rgba(255, 255, 255, 0.04)';
    return {
      backgroundColor: baseBg,
      backgroundImage: `linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px)`,
      backgroundSize: '24px 24px',
    };
  }
  return { backgroundColor: baseBg };
}

export function DiagramViewport({
  source,
  svg,
  theme,
  scale,
  pan,
  isPanning,
  bgStyle,
  renderError,
  showingStaleFallback,
  selectedNode,
  hasWorkspaceFolder,
  processing,
  viewportRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onFixWithAi,
  onDismissNode,
  onAskAboutNode,
  onApplyBlueprint,
  onSendPrompt,
}: DiagramViewportProps) {
  const empty = !source.trim();

  return (
    <div className="relative flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">
      {renderError && (
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-amber-500/30 bg-amber-500/10 text-xs text-amber-200 z-20">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span className="truncate">
              {renderError.line ? `Line ${renderError.line}: ` : ''}
              {renderError.message}
              {showingStaleFallback ? ' — showing last valid diagram' : ''}
            </span>
          </div>
          {onSendPrompt && (
            <button
              type="button"
              disabled={processing}
              onClick={onFixWithAi}
              className="shrink-0 flex items-center gap-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 px-2.5 py-1 text-2xs font-semibold text-amber-100 border border-amber-400/30 cursor-pointer transition disabled:opacity-50"
            >
              <Wand2 className="h-3 w-3" />
              Fix with AI
            </button>
          )}
        </div>
      )}

      {empty ? (
        <div
          className="flex-1 overflow-auto min-h-0 flex items-center justify-center"
          style={viewportBackgroundStyle(bgStyle, theme)}
        >
          <DiagramEmptyState
            hasWorkspaceFolder={hasWorkspaceFolder}
            onApplyBlueprint={onApplyBlueprint}
            onSendPrompt={onSendPrompt}
          />
        </div>
      ) : (
        <div
          ref={viewportRef}
          className={`relative flex-1 min-h-0 overflow-hidden select-none touch-none ${
            isPanning ? 'cursor-grabbing' : 'cursor-grab'
          }`}
          style={viewportBackgroundStyle(bgStyle, theme)}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <div
            className="w-full h-full flex items-center justify-center p-8 pointer-events-none"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`,
              transformOrigin: 'center center',
            }}
          >
            {svg ? (
              <MermaidSvg
                svg={svg}
                className="pointer-events-auto [&_svg]:max-w-none [&_svg]:h-auto [&_svg]:select-none [&_g.node]:cursor-pointer [&_g.actor]:cursor-pointer [&_g.cluster-label]:cursor-pointer [&_g.er]:cursor-pointer [&_g.classGroup]:cursor-pointer"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-subtle">
                <Sparkles className="h-6 w-6 animate-pulse text-indigo-400" />
                <span className="text-xs">Rendering Mermaid diagram…</span>
              </div>
            )}
          </div>

          {selectedNode && (
            <div
              className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 rounded-xl border border-indigo-400/30 bg-surface-elevated/95 px-3 py-2 shadow-2xl backdrop-blur-md"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <span className="max-w-[180px] truncate text-xs font-semibold text-white">
                {selectedNode.label}
              </span>
              {selectedNode.line && (
                <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-3xs font-mono text-indigo-300">
                  L{selectedNode.line}
                </span>
              )}
              <div className="h-4 w-[1px] bg-white/[0.1]" />
              {onSendPrompt && (
                <>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => onAskAboutNode('expand')}
                    className="flex items-center gap-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 px-2 py-1 text-2xs font-medium text-indigo-200 border-0 cursor-pointer transition disabled:opacity-50"
                  >
                    <Expand className="h-3 w-3" />
                    Expand
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => onAskAboutNode('explain')}
                    className="flex items-center gap-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] px-2 py-1 text-2xs font-medium text-white border-0 cursor-pointer transition disabled:opacity-50"
                  >
                    <Info className="h-3 w-3" />
                    Explain
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onDismissNode}
                aria-label="Clear selected node"
                className="p-1 rounded-md text-subtle hover:text-white hover:bg-white/[0.08] bg-transparent border-0 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
