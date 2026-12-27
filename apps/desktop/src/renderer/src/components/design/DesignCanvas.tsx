import React, { useMemo, useState, useCallback, type CSSProperties } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Download,
  Layers,
  Sparkles,
  ChevronDown,
  Maximize2,
  Minimize2,
  Play,
  Wand2,
} from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { DesignArtboard, DesignCanvasPatch, DesignDocument, DesignElement, DesignExportFormat } from '@flexcrew/core/types/design.js';
import { DesignLayersPanel } from './DesignLayersPanel.js';
import { DesignInspector } from './DesignInspector.js';
import { SideChatLauncher } from '../sideChat/SideChatLauncher.js';
import { CodeItButton } from './CodeItButton.js';
import { DesignPrototypePlayer } from './DesignPrototypePlayer.js';
import { withFontFallback } from '@flexcrew/core/services/design/designFonts.js';
import { designElementClass } from '@flexcrew/core/services/design/designMotion.js';
import { useDesignMotion } from '../../hooks/useDesignMotion.js';
import { useDesignPrototype } from '../../hooks/useDesignPrototype.js';

interface DesignCanvasProps {
  document: DesignDocument | null | undefined;
  processing?: boolean;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onExport: (format: DesignExportFormat) => void;
  onPatch: (patch: DesignCanvasPatch) => void;
  /** "Code it" handoff state, owned by the page. */
  codeIt?: { busy: boolean; disabledReason: string | null; onClick: () => void };
}

interface DragState {
  id: string;
  startClientX: number;
  startClientY: number;
  dx: number;
  dy: number;
}

interface RenderElementProps {
  el: DesignElement;
  scale: number;
  selected: boolean;
  dragOffset?: { dx: number; dy: number };
  onSelect: (id: string) => void;
  onDragStart: (id: string, e: React.PointerEvent) => void;
  children?: React.ReactNode;
}

/** Export menu entries; `html` is the self-contained interactive prototype. */
const DESIGN_EXPORT_OPTIONS: { fmt: DesignExportFormat; label: string }[] = [
  { fmt: 'html', label: 'Interactive prototype' },
  { fmt: 'fig', label: 'Figma' },
  { fmt: 'xd', label: 'Adobe XD' },
  { fmt: 'svg', label: 'SVG' },
];

function isContainer(type: DesignElement['type']) {
  return type === 'frame' || type === 'group';
}

function renderElementContent(el: DesignElement, scale: number, base: CSSProperties, children?: React.ReactNode) {
  if (el.type === 'frame' || el.type === 'group') {
    return (
      <div
        style={{
          ...base,
          position: 'relative',
          left: 0,
          top: 0,
          background: el.fill ?? (el.type === 'frame' ? '#ffffff' : 'transparent'),
          border: el.stroke ? `${(el.strokeWidth ?? 1) * scale}px solid ${el.stroke}` : undefined,
          borderRadius: el.borderRadius ? el.borderRadius * scale : undefined,
          boxShadow: el.shadow,
          overflow: el.type === 'frame' && el.clipContent !== false ? 'hidden' : 'visible',
        }}
      >
        {children}
      </div>
    );
  }

  if (el.type === 'text') {
    return (
      <div
        style={{
          ...base,
          color: el.color ?? '#f4f4f5',
          fontSize: (el.fontSize ?? 16) * scale,
          fontWeight: el.fontWeight ?? 400,
          fontFamily: withFontFallback(el.fontFamily),
          textAlign: el.textAlign ?? 'left',
          lineHeight: el.lineHeight ?? 1.4,
          letterSpacing: el.letterSpacing,
          display: 'flex',
          alignItems: 'flex-start',
          whiteSpace: 'pre-wrap',
          background: 'transparent',
          height: 'auto',
          minHeight: el.height * scale,
        }}
      >
        {el.text}
      </div>
    );
  }

  if (el.type === 'ellipse') {
    return (
      <div
        style={{
          ...base,
          borderRadius: '50%',
          background: el.fill ?? 'transparent',
          border: el.stroke ? `${(el.strokeWidth ?? 1) * scale}px solid ${el.stroke}` : undefined,
        }}
      />
    );
  }

  if (el.type === 'image' && el.imageSrc) {
    return (
      <img
        src={el.imageSrc}
        alt={el.name ?? 'image'}
        style={{
          ...base,
          objectFit: 'cover',
          borderRadius: (el.borderRadius ?? 8) * scale,
        }}
        draggable={false}
        onError={(e) => {
          (e.target as HTMLImageElement).style.display = 'none';
        }}
      />
    );
  }

  const isButton = el.type === 'button';
  const isCard = el.type === 'card';
  const isNavbar = el.type === 'navbar';
  const isInput = el.type === 'input';

  return (
    <div
      style={{
        ...base,
        background: el.fill ?? (isButton ? 'rgb(var(--c-brand))' : isCard ? 'rgb(var(--c-surface-elevated))' : isNavbar ? 'rgb(var(--c-surface-panel))' : isInput ? 'rgb(var(--c-surface-elevated))' : 'rgb(var(--c-surface))'),
        border: el.stroke
          ? `${(el.strokeWidth ?? 1) * scale}px solid ${el.stroke}`
          : isCard
            ? `${1 * scale}px solid rgb(var(--c-fg) / 0.08)`
            : undefined,
        borderRadius: (el.borderRadius ?? (isButton || isInput ? 10 : isCard ? 16 : 0)) * scale,
        display: 'flex',
        alignItems: 'center',
        justifyContent: isButton ? 'center' : 'flex-start',
        padding: (el.padding ?? (isCard ? 24 : isButton ? 12 : 16)) * scale,
        color: el.color ?? (isButton ? 'rgb(var(--c-brand-on))' : 'rgb(var(--c-fg))'),
        fontSize: (el.fontSize ?? (isButton ? 14 : 16)) * scale,
        fontWeight: isButton ? 600 : 400,
        fontFamily: withFontFallback(el.fontFamily),
        boxShadow: el.shadow ?? (isCard ? '0 8px 32px rgb(var(--c-scrim) / 0.35)' : isButton ? '0 4px 14px rgb(var(--c-brand) / 0.35)' : undefined),
      }}
    >
      {el.text}
    </div>
  );
}

function CanvasElement({ el, scale, selected, dragOffset, onSelect, onDragStart, children }: RenderElementProps) {
  if (el.visible === false) return null;

  const locked = el.locked === true;
  const ox = (dragOffset?.dx ?? 0) * scale;
  const oy = (dragOffset?.dy ?? 0) * scale;

  const base: CSSProperties = {
    position: 'relative',
    left: 0,
    top: 0,
    width: el.width * scale,
    height: el.height * scale,
    opacity: el.opacity ?? 1,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
    zIndex: el.zIndex ?? 1,
    boxShadow: el.shadow,
    borderRadius: el.borderRadius ? el.borderRadius * scale : undefined,
  };

  return (
    <div
      className={cn('absolute', designElementClass(el.id), !locked && 'cursor-move')}
      style={{
        left: el.x * scale + ox,
        top: el.y * scale + oy,
        width: el.width * scale,
        height: el.height * scale,
        zIndex: el.zIndex ?? 1,
        outline: selected ? '2px solid rgb(var(--c-brand))' : undefined,
        outlineOffset: '1px',
      }}
      onPointerDown={(e) => {
        e.stopPropagation();
        onSelect(el.id);
        if (!locked) {
          e.currentTarget.setPointerCapture(e.pointerId);
          onDragStart(el.id, e);
        }
      }}
    >
      {renderElementContent(el, scale, base, children)}
    </div>
  );
}

function ArtboardView({
  artboard,
  scale,
  selectedId,
  onSelect,
  onDragElement,
}: {
  artboard: DesignArtboard;
  scale: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onDragElement: (id: string, dx: number, dy: number) => void;
}) {
  const [drag, setDrag] = React.useState<DragState | null>(null);

  const sorted = useMemo(
    () => [...artboard.elements].sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0)),
    [artboard.elements],
  );

  const handleDragStart = useCallback((id: string, e: React.PointerEvent) => {
    setDrag({ id, startClientX: e.clientX, startClientY: e.clientY, dx: 0, dy: 0 });
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (!drag) return;
      const dx = (e.clientX - drag.startClientX) / scale;
      const dy = (e.clientY - drag.startClientY) / scale;
      setDrag((d) => d ? { ...d, dx, dy } : null);
    },
    [drag, scale],
  );

  const handlePointerUp = useCallback(() => {
    if (drag && (Math.abs(drag.dx) > 0.5 || Math.abs(drag.dy) > 0.5)) {
      onDragElement(drag.id, drag.dx, drag.dy);
    }
    setDrag(null);
  }, [drag, onDragElement]);

  const renderElement = useCallback(
    (el: DesignElement, allElements: DesignElement[]): React.ReactNode => {
      const childEls = isContainer(el.type)
        ? allElements
            .filter((c) => c.parentId === el.id)
            .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
        : [];
      const isDragging = drag?.id === el.id;
      return (
        <CanvasElement
          key={el.id}
          el={el}
          scale={scale}
          selected={el.id === selectedId}
          dragOffset={isDragging ? { dx: drag.dx, dy: drag.dy } : undefined}
          onSelect={onSelect}
          onDragStart={handleDragStart}
        >
          {childEls.map((child) => renderElement(child, allElements))}
        </CanvasElement>
      );
    },
    [scale, selectedId, drag, onSelect, handleDragStart],
  );

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-xl shadow-xl ${sorted.length === 0 ? 'border border-dashed border-white/20' : 'ring-1 ring-white/10 shadow-black/20'}`}
      style={{
        width: artboard.width * scale,
        height: artboard.height * scale,
        // An empty artboard follows the app theme; once designed, the document's own background applies.
        background: sorted.length === 0 ? 'rgb(var(--c-card))' : artboard.background,
        userSelect: drag ? 'none' : undefined,
        cursor: drag ? 'grabbing' : undefined,
      }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onSelect(null); }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
    >
      {sorted.filter((el) => !el.parentId).map((el) => renderElement(el, sorted))}
    </div>
  );
}

export function DesignCanvas({ document, processing, fullscreen, onToggleFullscreen, onExport, onPatch, codeIt }: DesignCanvasProps) {
  const [activeArtboardIndex, setActiveArtboardIndex] = useState(0);
  const [scale, setScale] = useState(0.55);
  const [exportOpen, setExportOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [layersPanelOpen, setLayersPanelOpen] = useState(false);

  const artboards = document?.artboards ?? [];
  const activeArtboard = artboards[activeArtboardIndex] ?? artboards[0];
  const selectedElement = activeArtboard?.elements.find((e) => e.id === selectedId) ?? null;
  const motion = useDesignMotion(activeArtboard?.elements);
  const prototype = useDesignPrototype(document);

  const zoomIn = () => setScale((s) => Math.min(1.2, s + 0.1));
  const zoomOut = () => setScale((s) => Math.max(0.25, s - 0.1));

  const handleDragElement = useCallback(
    (id: string, dx: number, dy: number) => {
      if (!activeArtboard) return;
      const el = activeArtboard.elements.find((e) => e.id === id);
      if (!el || el.locked) return;
      onPatch({
        artboardId: activeArtboard.id,
        elements: [{ ...el, x: Math.round(el.x + dx), y: Math.round(el.y + dy) }],
      });
    },
    [activeArtboard, onPatch],
  );

  const handlePatch = useCallback(
    (patch: DesignCanvasPatch) => {
      onPatch(patch);
    },
    [onPatch],
  );

  return (
    <div className="flex flex-col h-full min-h-0 bg-surface-canvas">
      {motion.css && <style>{motion.css}</style>}
      {prototype.open && prototype.html && <DesignPrototypePlayer html={prototype.html} frameRef={prototype.frameRef} onClose={prototype.close} />}
      <div className="pane-header shrink-0 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-4 py-2.5 border-b border-white/[0.06] bg-transparent">
        <div className="flex flex-[1_1_220px] items-center gap-2 min-w-0 overflow-hidden">
          <div className="flex shrink-0 items-center gap-1.5 text-brand-light">
            <Layers className="h-4 w-4" />
            <span className="text-xs font-semibold text-white truncate max-w-[110px]">
              {document?.name ?? 'Untitled'}
            </span>
          </div>
          {artboards.length > 1 && (
            <div className="flex min-w-0 items-center gap-1 ml-2 overflow-x-auto whitespace-nowrap">
              {artboards.map((ab, i) => (
                <button
                  key={ab.id}
                  type="button"
                  onClick={() => {
                    setActiveArtboardIndex(i);
                    setSelectedId(null);
                  }}
                  className={cn(
                    'shrink-0 px-2.5 py-1 rounded-lg text-2xs font-medium border-0 cursor-pointer transition',
                    i === activeArtboardIndex
                      ? 'bg-brand/20 text-brand-lighter'
                      : 'bg-transparent text-muted-foreground hover:text-white hover:bg-white/[0.04]',
                  )}
                >
                  {ab.name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {!fullscreen && <SideChatLauncher />}
          {processing && (
            <span className="text-2xs text-brand-light animate-pulse mr-2">Designing…</span>
          )}
          <button
            type="button"
            onClick={() => motion.setEnabled(!motion.enabled)}
            className={cn(
              'p-1.5 rounded-lg hover:bg-white/[0.06] border-0 cursor-pointer bg-transparent',
              motion.enabled ? 'text-brand-light' : 'text-muted-foreground hover:text-white',
            )}
            title={motion.enabled ? 'Animations on — click to pause on canvas' : 'Animations paused — click to play on canvas'}
          >
            <Wand2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={prototype.play}
            disabled={artboards.length === 0}
            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent disabled:opacity-40"
            title="Play the interactive prototype"
          >
            <Play className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={zoomOut}
            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            title="Zoom out"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <span className="pane-header-label text-2xs text-muted-foreground tabular-nums w-10 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            onClick={zoomIn}
            className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            title="Zoom in"
          >
            <ZoomIn className="h-4 w-4" />
          </button>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent ml-1"
              title={fullscreen ? 'Exit full screen (Esc)' : 'Full screen'}
            >
              {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>
          )}

          {codeIt && (
            <div className="ml-1">
              <CodeItButton busy={codeIt.busy} disabledReason={codeIt.disabledReason} onClick={codeIt.onClick} />
            </div>
          )}

          <div className="relative ml-1">
            <button
              type="button"
              onClick={() => setExportOpen((o) => !o)}
              aria-label="Export"
              title="Export"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand hover:bg-brand-hover text-brand-on text-xs font-medium border-0 cursor-pointer transition"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="pane-header-label">Export</span>
              <ChevronDown className="h-3 w-3 opacity-70" />
            </button>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 top-full mt-1 z-50 min-w-[160px] rounded-xl bg-surface-input border border-white/[0.08] shadow-xl py-1">
                  {DESIGN_EXPORT_OPTIONS.map(({ fmt, label }) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => {
                        setExportOpen(false);
                        onExport(fmt);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-subtle-light hover:bg-white/[0.06] hover:text-white border-0 cursor-pointer bg-transparent"
                    >
                      <span className="uppercase font-bold text-brand-light w-10">{fmt}</span>
                      <span className="text-muted-foreground">
                        {label}
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-1 min-h-0">
        {activeArtboard && (
          <DesignLayersPanel
            elements={activeArtboard.elements}
            artboardId={activeArtboard.id}
            selectedId={selectedId}
            collapsed={!layersPanelOpen}
            onToggleCollapse={() => setLayersPanelOpen((o) => !o)}
            onSelect={setSelectedId}
            onPatch={handlePatch}
          />
        )}

        <div className="relative flex min-h-0 min-w-0 flex-1">
        {/* Over the canvas, not in the artboard: that can be wider than the canvas, and the hint would scroll out of view. */}
        {activeArtboard?.elements.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 px-4 text-center text-subtle">
            <Sparkles className="h-8 w-8 text-brand-light" />
            <p className="m-0 text-sm">Describe your design in chat to get started</p>
          </div>
        )}
        <div
          className="flex-1 overflow-auto min-h-0 min-w-0"
          style={{
            backgroundImage: 'radial-gradient(circle, rgb(var(--c-fg) / 0.07) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        >
          <div className="flex items-center justify-center min-h-full p-8">
            {activeArtboard ? (
              <ArtboardView
                artboard={activeArtboard}
                scale={scale}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onDragElement={handleDragElement}
              />
            ) : (
              <div className="flex flex-col items-center gap-3 text-subtle">
                <Sparkles className="h-10 w-10 text-brand-light" />
                <p className="text-sm">Your canvas is ready</p>
              </div>
            )}
          </div>
        </div>
        </div>

        <DesignInspector
          element={selectedElement}
          artboardId={activeArtboard?.id ?? ''}
          onPatch={handlePatch}
          onClose={() => setSelectedId(null)}
        />
      </div>
    </div>
  );
}
