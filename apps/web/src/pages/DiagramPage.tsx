import { Download, GitBranch, Plus, Trash2 } from 'lucide-react';
import { EmptyState, PageHeader } from '@flexcrew/ui';
import { StudioAiBar } from '../components/chat/StudioAiBar.js';
import { DIAGRAM_TEMPLATES, useDiagramStudio } from '../hooks/useDiagramStudio.js';

/** Web Diagram Studio: Mermaid editor, live node-edge preview, templates, and SVG/MMD export. */
export function DiagramPage() {
  const studio = useDiagramStudio();
  const cols = Math.max(1, Math.min(3, studio.graph.nodes.length));
  const positions = new Map<string, { x: number; y: number }>();
  studio.graph.nodes.forEach((n, idx) => {
    positions.set(n.id, { x: 40 + (idx % cols) * 220, y: 40 + Math.floor(idx / cols) * 96 });
  });
  const svgW = Math.max(480, 80 + cols * 220);
  const svgH = Math.max(260, 80 + Math.max(1, Math.ceil(studio.graph.nodes.length / cols)) * 96);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        variant="pane"
        icon={GitBranch}
        title="Diagram Studio"
        subtitle="Mermaid diagrams with live preview and SVG export"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {DIAGRAM_TEMPLATES.map((tpl) => (
              <button key={tpl.name} type="button" onClick={() => studio.create(tpl)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white">
                <Plus className="h-3.5 w-3.5" /> {tpl.name}
              </button>
            ))}
            {studio.active && (
              <>
                <button type="button" onClick={studio.exportMmd}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white">
                  <Download className="h-3.5 w-3.5" /> .mmd
                </button>
                <button type="button" onClick={studio.exportSvg}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on hover:bg-brand-hover">
                  <Download className="h-3.5 w-3.5" /> Export SVG
                </button>
              </>
            )}
          </div>
        }
      />

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-56 shrink-0 flex-col border-r border-white/[0.06] bg-surface-sidebar p-2 md:flex">
          <p className="m-0 px-2 pb-1.5 pt-1 text-2xs font-medium uppercase tracking-wide text-subtle-dim">Diagrams</p>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
            {studio.diagrams.map((item) => (
              <div key={item.id} className={`group flex items-center justify-between gap-1 rounded-lg px-2.5 py-1.5 text-xs ${studio.active?.id === item.id ? 'bg-white/10 text-white' : 'text-subtle hover:bg-white/[0.05] hover:text-white'}`}>
                <button type="button" onClick={() => studio.setActiveId(item.id)} className="min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-inherit">
                  {item.title}
                </button>
                <button type="button" aria-label={`Delete ${item.title}`} onClick={() => studio.remove(item.id)}
                  className="cursor-pointer border-0 bg-transparent p-1 text-subtle opacity-0 hover:text-red-300 group-hover:opacity-100">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        {!studio.active ? (
          <div className="flex min-h-0 flex-1 items-center justify-center">
            <EmptyState icon={GitBranch} title="No diagrams yet" hint="Create a Flowchart, Sequence, or Architecture diagram above." />
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
            <div className="flex min-h-0 flex-col border-b border-white/[0.06] lg:border-b-0 lg:border-r">
              <div className="flex items-center gap-2 border-b border-white/[0.06] px-4 py-2">
                <input
                  aria-label="Diagram title"
                  value={studio.active.title}
                  onChange={(e) => studio.updateActive({ title: e.target.value })}
                  className="min-w-0 flex-1 rounded-md border border-white/10 bg-surface-input px-2.5 py-1 text-xs font-medium text-white outline-none focus:border-brand"
                />
              </div>
              <textarea
                aria-label="Mermaid source"
                spellCheck={false}
                value={studio.active.source}
                onChange={(e) => studio.updateActive({ source: e.target.value })}
                className="min-h-0 flex-1 resize-none border-0 bg-surface-code p-4 font-mono text-xs leading-relaxed text-white outline-none"
              />
            </div>

            <div className="flex min-h-0 flex-col overflow-auto bg-surface-canvas p-6">
              {studio.graph.nodes.length === 0 ? (
                <EmptyState compact title="Add nodes and arrows" hint="Example: A[Start] --> B[Finish]" />
              ) : (
                <div className="m-auto overflow-auto rounded-2xl border border-white/10 bg-surface-card p-4">
                  <svg width={svgW} height={svgH} viewBox={`0 0 ${svgW} ${svgH}`} className="max-w-full">
                    <defs>
                      <marker id="web-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                        <path d="M 0 0 L 10 5 L 0 10 z" className="fill-brand" />
                      </marker>
                    </defs>
                    {studio.graph.edges.map((edge, idx) => {
                      const a = positions.get(edge.from);
                      const b = positions.get(edge.to);
                      if (!a || !b) return null;
                      const x1 = a.x + 80; const y1 = a.y + 24;
                      const x2 = b.x + 80; const y2 = b.y + 24;
                      return (
                        <g key={`${edge.from}-${edge.to}-${idx}`}>
                          <line x1={x1} y1={y1} x2={x2} y2={y2} className="stroke-brand" strokeWidth={2} markerEnd="url(#web-arrow)" />
                          {edge.label && (
                            <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6} textAnchor="middle" className="fill-subtle text-2xs">{edge.label}</text>
                          )}
                        </g>
                      );
                    })}
                    {studio.graph.nodes.map((node) => {
                      const pos = positions.get(node.id)!;
                      return (
                        <g key={node.id} transform={`translate(${pos.x}, ${pos.y})`}>
                          <rect width={160} height={48} rx={10} className="fill-surface-input stroke-brand" strokeWidth={1.5} />
                          <text x={80} y={29} textAnchor="middle" className="fill-white text-xs font-medium">{node.label}</text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
      {studio.active && (
        <StudioAiBar
          placeholder="Ask AI to edit or generate this Mermaid diagram (e.g. 'Add Redis cache between API and Postgres')…"
          systemPrompt="Return ONLY valid Mermaid diagram code (no markdown fences, no explanation)."
          context={`Current Mermaid diagram:\n${studio.active.source}`}
          onReply={(text) => {
            const clean = text.replace(/^```(?:mermaid)?\n?/i, '').replace(/\n?```$/, '').trim();
            if (clean) studio.updateActive({ source: clean });
          }}
        />
      )}
    </div>
  );
}
