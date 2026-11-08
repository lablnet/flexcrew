import { useRef, type PointerEvent } from 'react';
import { Code2, Download, Layers, Palette, Plus, Trash2, ZoomIn, ZoomOut } from 'lucide-react';
import { EmptyState, InlineError, PageHeader } from '@flexcrew/ui';
import { useDesignHandoff } from '../hooks/useDesignHandoff.js';
import { ANIMATIONS } from '../lib/designExport.js';
import type { DesignAnimation } from '../lib/types.js';
import { StudioAiBar } from '../components/chat/StudioAiBar.js';
import { useDesignStudio, type DesignNodeKind } from '../hooks/useDesignStudio.js';

const ADD_KINDS: ReadonlyArray<{ kind: DesignNodeKind; label: string }> = [
  { kind: 'frame', label: 'Frame' },
  { kind: 'card', label: 'Card' },
  { kind: 'button', label: 'Button' },
  { kind: 'text', label: 'Text' },
];

/** Web Design Studio: interactive canvas, layers panel, properties inspector, and SVG/JSON export. */
export function DesignPage() {
  const studio = useDesignStudio();
  const handoff = useDesignHandoff();
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const startDrag = (e: PointerEvent, id: string, origX: number, origY: number) => {
    studio.setSelectedId(id);
    dragRef.current = { id, startX: e.clientX, startY: e.clientY, origX, origY };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const moveDrag = (e: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = Math.round((e.clientX - d.startX) / studio.zoom);
    const dy = Math.round((e.clientY - d.startY) / studio.zoom);
    studio.updateSelected({ x: d.origX + dx, y: d.origY + dy });
  };

  const endDrag = () => { dragRef.current = null; };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        variant="pane"
        icon={Palette}
        title="Design Studio"
        subtitle="Browser UI canvas with layers, inspector, and SVG/JSON export"
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {ADD_KINDS.map(({ kind, label }) => (
              <button key={kind} type="button" onClick={() => studio.addNode(kind)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white">
                <Plus className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
            <button type="button" onClick={() => studio.setZoom(Math.max(0.5, studio.zoom - 0.1))} aria-label="Zoom out"
              className="cursor-pointer rounded-md border border-white/10 bg-white/[0.04] p-1 text-subtle hover:text-white">
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="text-2xs text-subtle">{Math.round(studio.zoom * 100)}%</span>
            <button type="button" onClick={() => studio.setZoom(Math.min(2, studio.zoom + 0.1))} aria-label="Zoom in"
              className="cursor-pointer rounded-md border border-white/10 bg-white/[0.04] p-1 text-subtle hover:text-white">
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button type="button" onClick={studio.exportDesignJson}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-subtle-light hover:text-white">
              <Download className="h-3.5 w-3.5" /> JSON
            </button>
            <button type="button" disabled={handoff.busy || studio.nodes.length === 0} onClick={() => void handoff.codeIt('Design', studio.nodes)}
              title="Start a Code chat that builds this design"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-subtle-light hover:text-white disabled:opacity-40">
              <Code2 className="h-3.5 w-3.5" /> {handoff.busy ? 'Starting…' : 'Code it'}
            </button>
            <button type="button" onClick={studio.exportHtml}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-subtle-light hover:text-white">
              <Download className="h-3.5 w-3.5" /> HTML
            </button>
            <button type="button" onClick={studio.exportSvg}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on hover:bg-brand-hover">
              <Download className="h-3.5 w-3.5" /> SVG
            </button>
          </div>
        }
      />
      {(handoff.error || studio.error) && <div className="px-4 pt-3"><InlineError message={(handoff.error ?? studio.error)!} /></div>}

      <div className="flex min-h-0 flex-1">
        {/* Layers panel */}
        <aside className="hidden w-52 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar p-2 md:flex">
          <p className="m-0 flex items-center gap-1.5 px-2 pb-2 pt-1 text-2xs font-medium uppercase tracking-wide text-subtle-dim">
            <Layers className="h-3.5 w-3.5" /> Layers ({studio.nodes.length})
          </p>
          <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
            {studio.nodes.map((node) => (
              <button
                key={node.id}
                type="button"
                onClick={() => studio.setSelectedId(node.id)}
                className={`flex w-full cursor-pointer items-center justify-between rounded-lg border-0 px-2.5 py-1.5 text-left text-xs ${
                  studio.selectedId === node.id ? 'bg-brand/20 font-medium text-white' : 'bg-transparent text-subtle hover:bg-white/[0.05] hover:text-white'
                }`}
              >
                <span className="truncate">{node.name}</span>
                <span className="text-3xs uppercase text-subtle-dim">{node.kind}</span>
              </button>
            ))}
          </div>
        </aside>

        {/* Interactive Canvas */}
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-surface-canvas p-6">
          <div
            style={{ transform: `scale(${studio.zoom})`, transformOrigin: 'center' }}
            className="relative h-[420px] w-[640px] shrink-0 overflow-hidden rounded-2xl border border-white/10 bg-surface-code shadow-2xl"
          >
            {studio.nodes.map((node) => {
              const active = node.id === studio.selectedId;
              return (
                <div
                  key={node.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => studio.setSelectedId(node.id)}
                  onPointerDown={(e) => startDrag(e, node.id, node.x, node.y)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') studio.setSelectedId(node.id); }}
                  style={{
                    left: node.x,
                    top: node.y,
                    width: node.width,
                    height: node.height,
                    backgroundColor: node.fill,
                    color: node.textColor,
                    borderRadius: node.radius,
                  }}
                  className={`absolute flex cursor-pointer select-none items-center px-3.5 transition ${
                    node.kind === 'button' ? 'justify-center font-medium text-sm' : node.kind === 'text' ? 'text-xl font-semibold' : 'text-sm'
                  } ${active ? 'ring-2 ring-brand' : 'hover:ring-1 hover:ring-white/30'}`}
                >
                  <span className="truncate">{node.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Inspector */}
        <aside className="hidden w-64 shrink-0 flex-col border-l border-white/[0.06] bg-surface-sidebar p-4 lg:flex">
          {!studio.selected ? (
            <EmptyState compact title="No layer selected" hint="Click any layer on the canvas to edit its properties." />
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-subtle-dim">Inspector</span>
                <button type="button" onClick={studio.removeSelected} aria-label="Delete layer"
                  className="cursor-pointer rounded-md border-0 bg-transparent p-1 text-subtle hover:bg-red-500/15 hover:text-red-300">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <label className="block space-y-1 text-xs text-subtle">
                <span>Name</span>
                <input value={studio.selected.name} onChange={(e) => studio.updateSelected({ name: e.target.value })}
                  className="w-full rounded-md border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand" />
              </label>
              <label className="block space-y-1 text-xs text-subtle">
                <span>Label</span>
                <input value={studio.selected.label} onChange={(e) => studio.updateSelected({ label: e.target.value })}
                  className="w-full rounded-md border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand" />
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['x', 'y', 'width', 'height'] as const).map((field) => (
                  <label key={field} className="block space-y-1 text-xs text-subtle">
                    <span className="uppercase">{field}</span>
                    <input type="number" value={studio.selected![field]} onChange={(e) => studio.updateSelected({ [field]: Number(e.target.value) })}
                      className="w-full rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand" />
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1 text-xs text-subtle">
                  <span>Fill</span>
                  <input type="color" value={studio.selected.fill === 'transparent' ? '#000000' : studio.selected.fill}
                    onChange={(e) => studio.updateSelected({ fill: e.target.value })}
                    className="h-8 w-full cursor-pointer rounded-md border border-white/10 bg-transparent p-0.5" />
                </label>
                <label className="block space-y-1 text-xs text-subtle">
                  <span>Opens screen (prototype)</span>
                  <select aria-label="Opens screen" value={studio.selected.link ?? ''} onChange={(e) => studio.updateSelected({ link: e.target.value || undefined })}
                    className="w-full rounded-md border border-white/10 bg-surface-input px-2 py-1.5 text-xs text-white outline-none">
                    <option value="">Nothing</option>
                    {studio.nodes.filter((n) => n.kind === 'frame' && n.id !== studio.selected!.id).map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs text-subtle">
                  <span>Animation (HTML export)</span>
                  <select aria-label="Animation" value={studio.selected.animation ?? 'none'} onChange={(e) => studio.updateSelected({ animation: e.target.value as DesignAnimation })}
                    className="w-full rounded-md border border-white/10 bg-surface-input px-2 py-1.5 text-xs text-white outline-none">
                    {ANIMATIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
                  </select>
                </label>
                <label className="block space-y-1 text-xs text-subtle">
                  <span>Radius</span>
                  <input type="number" min={0} max={64} value={studio.selected.radius} onChange={(e) => studio.updateSelected({ radius: Number(e.target.value) })}
                    className="w-full rounded-md border border-white/10 bg-surface-input px-2 py-1.5 text-xs text-white outline-none focus:border-brand" />
                </label>
              </div>
            </div>
          )}
        </aside>
      </div>
      <StudioAiBar
        mode="design"
        onChanged={studio.reload}
        placeholder="Ask AI to build or change this design (e.g. 'Add a pricing card with a button')…"
        systemPrompt=""
        context={`The user is looking at their most recently updated design (call list_designs, the first entry). It currently has ${studio.nodes.length} elements: ${JSON.stringify(studio.nodes.slice(0, 60))}`}
      />
    </div>
  );
}
