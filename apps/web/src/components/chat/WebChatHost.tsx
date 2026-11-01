import { useMemo, type ReactNode } from 'react';
import { ChatHostProvider, type ChatHostApi } from '@flexcrew/ui';
import { apiClient } from '../../hooks/useApi.js';
import { parseMermaidPreview } from '../../hooks/useDiagramStudio.js';
import { blobToDataUrl } from '../../lib/files.js';
import { modelLabel } from '../../lib/models.js';
import { WebReadAloudButton } from './WebReadAloudButton.js';

const readAttachmentPreview = async (id: string): Promise<string | null> => {
  try { return await blobToDataUrl(await apiClient.attachmentBlob(id)); } catch { return null; }
};

function renderMermaid(source: string): ReactNode {
  const graph = parseMermaidPreview(source);
  if (graph.nodes.length === 0) return null;
  const cols = Math.max(1, Math.min(3, graph.nodes.length));
  const positions = new Map<string, { x: number; y: number }>();
  graph.nodes.forEach((n, idx) => {
    positions.set(n.id, { x: 24 + (idx % cols) * 190, y: 24 + Math.floor(idx / cols) * 80 });
  });
  const w = Math.max(400, 48 + cols * 190);
  const h = Math.max(140, 48 + Math.max(1, Math.ceil(graph.nodes.length / cols)) * 80);
  return (
    <div className="my-2 overflow-x-auto rounded-xl border border-white/10 bg-surface-code p-3">
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="max-w-full">
        <defs>
          <marker id="chat-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" className="fill-brand" />
          </marker>
        </defs>
        {graph.edges.map((e, i) => {
          const a = positions.get(e.from); const b = positions.get(e.to);
          if (!a || !b) return null;
          return <line key={i} x1={a.x + 70} y1={a.y + 20} x2={b.x + 70} y2={b.y + 20} className="stroke-brand" strokeWidth={1.75} markerEnd="url(#chat-arrow)" />;
        })}
        {graph.nodes.map((n) => {
          const pos = positions.get(n.id)!;
          return (
            <g key={n.id} transform={`translate(${pos.x}, ${pos.y})`}>
              <rect width={140} height={40} rx={8} className="fill-surface-input stroke-brand" strokeWidth={1.25} />
              <text x={70} y={24} textAnchor="middle" className="fill-white text-2xs font-medium">{n.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Supplies web capabilities (model labels, attachment previews, inline Mermaid, browser read-aloud) to shared `@flexcrew/ui` chat components. */
export function WebChatHost({ children }: { children: ReactNode }) {
  const value = useMemo<ChatHostApi>(() => ({
    modelLabel,
    readAttachmentPreview,
    renderMermaid,
    ReadAloudButton: WebReadAloudButton,
  }), []);

  return <ChatHostProvider value={value}>{children}</ChatHostProvider>;
}
