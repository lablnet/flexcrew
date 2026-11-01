import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { downloadFile } from '@flexcrew/ui';
import type { DiagramRecord } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

export const DIAGRAM_TEMPLATES: ReadonlyArray<{ name: string; source: string }> = [
  {
    name: 'Flowchart',
    source: `flowchart LR
  User["User Request"] --> Router["Mode Router"]
  Router --> Chat["Chat Agent"]
  Router --> Code["Code Agent"]
  Code --> Sandbox["Sandbox Runner"]`,
  },
  {
    name: 'Sequence',
    source: `sequenceDiagram
  User->>Web: Send prompt
  Web->>Server: POST /runs (SSE)
  Server->>LLM: Stream tokens
  LLM-->>Web: Live reply`,
  },
  {
    name: 'Architecture',
    source: `flowchart TD
  Web["FlexCrew Web"] --> API["Express API"]
  API --> DB[("Postgres")]
  API --> S3[("Workspace S3")]
  API --> Runner["Sandbox Runner"]`,
  },
];

export interface ParsedEdge {
  from: string;
  to: string;
  label?: string;
}

export interface ParsedGraph {
  nodes: Array<{ id: string; label: string }>;
  edges: ParsedEdge[];
}

/** Lightweight Mermaid graph parser for instant zero-dependency SVG preview. */
export function parseMermaidPreview(source: string): ParsedGraph {
  const nodeMap = new Map<string, string>();
  const edges: ParsedEdge[] = [];
  const edgeRe = /([A-Za-z0-9_]+)(?:\[\(?"?([^\]")]+)"?\)?\])?\s*(?:-->|-->>|->>|-\.->)\s*(?:\|([^|]+)\|)?\s*([A-Za-z0-9_]+)(?:\[\(?"?([^\]")]+)"?\)?\])?/;

  for (const rawLine of source.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('%%') || /^(flowchart|graph|sequenceDiagram|erDiagram)\b/.test(line)) continue;
    const match = edgeRe.exec(line);
    if (match) {
      const [, fromId, fromLabel, edgeLabel, toId, toLabel] = match;
      if (!nodeMap.has(fromId) || fromLabel) nodeMap.set(fromId, fromLabel ?? nodeMap.get(fromId) ?? fromId);
      if (!nodeMap.has(toId) || toLabel) nodeMap.set(toId, toLabel ?? nodeMap.get(toId) ?? toId);
      const colonIdx = line.indexOf(':');
      const seqLabel = !edgeLabel && colonIdx !== -1 ? line.slice(colonIdx + 1).trim() : edgeLabel?.trim();
      edges.push({ from: fromId, to: toId, label: seqLabel });
    }
  }
  return {
    nodes: [...nodeMap.entries()].map(([id, label]) => ({ id, label })),
    edges,
  };
}

export function buildDiagramSvg(title: string, graph: ParsedGraph): string {
  const colWidth = 220;
  const rowHeight = 96;
  const cols = Math.max(1, Math.min(3, graph.nodes.length));
  const positions = new Map<string, { x: number; y: number }>();
  graph.nodes.forEach((n, idx) => {
    positions.set(n.id, { x: 40 + (idx % cols) * colWidth, y: 40 + Math.floor(idx / cols) * rowHeight });
  });
  const width = Math.max(480, 80 + cols * colWidth);
  const rows = Math.max(1, Math.ceil(graph.nodes.length / cols));
  const height = Math.max(260, 80 + rows * rowHeight);

  const edgeSvg = graph.edges.map((e) => {
    const a = positions.get(e.from);
    const b = positions.get(e.to);
    if (!a || !b) return '';
    const x1 = a.x + 80; const y1 = a.y + 24;
    const x2 = b.x + 80; const y2 = b.y + 24;
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#6366f1" stroke-width="2" marker-end="url(#arrow)" />${
      e.label ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}" fill="#a1a1aa" font-size="11" text-anchor="middle">${e.label.replace(/</g, '&lt;')}</text>` : ''
    }`;
  }).join('');

  const nodeSvg = graph.nodes.map((n) => {
    const pos = positions.get(n.id)!;
    return `<g transform="translate(${pos.x},${pos.y})"><rect width="160" height="48" rx="10" fill="#18181b" stroke="#6366f1" stroke-width="1.5" /><text x="80" y="29" fill="#f4f4f5" font-size="13" font-family="system-ui,sans-serif" text-anchor="middle">${n.label.replace(/</g, '&lt;')}</text></g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${title.replace(/"/g, '&quot;')}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#6366f1" /></marker></defs><rect width="100%" height="100%" fill="#09090b" rx="12" />${edgeSvg}${nodeSvg}</svg>`;
}

/** Postgres-backed state and actions for Diagram Studio (`/diagram`). */
export function useDiagramStudio() {
  const api = useApi();
  const { data, loading, error, setData, reload } = useLoader(() => api.listDiagrams(), [api]);
  const diagrams = data ?? [];
  const [activeId, setActiveId] = useState<string>('');
  const [actionError, setActionError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!activeId && diagrams[0]) setActiveId(diagrams[0].id);
  }, [activeId, diagrams]);

  const active = useMemo<DiagramRecord | null>(() => diagrams.find((d) => d.id === activeId) ?? diagrams[0] ?? null, [diagrams, activeId]);
  const graph = useMemo(() => parseMermaidPreview(active?.source ?? ''), [active?.source]);

  const create = useCallback(async (template = DIAGRAM_TEMPLATES[0]) => {
    setActionError(null);
    try {
      const created = await api.createDiagram({ title: `${template.name} ${diagrams.length + 1}`, source: template.source });
      setData([created, ...diagrams]);
      setActiveId(created.id);
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [api, diagrams, setData]);

  const updateActive = useCallback((patch: Partial<Pick<DiagramRecord, 'title' | 'source'>>) => {
    if (!active) return;
    const id = active.id;
    setData(diagrams.map((d) => d.id === id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d));
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void api.updateDiagram(id, patch).catch((e) => setActionError(errorMessage(e)));
    }, 450);
  }, [active, api, diagrams, setData]);

  const remove = useCallback(async (id: string) => {
    setActionError(null);
    try {
      await api.deleteDiagram(id);
      const next = diagrams.filter((d) => d.id !== id);
      setData(next);
      if (activeId === id) setActiveId(next[0]?.id ?? '');
    } catch (e) {
      setActionError(errorMessage(e));
    }
  }, [activeId, api, diagrams, setData]);

  const exportMmd = useCallback(() => {
    if (!active) return;
    downloadFile(`${active.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'diagram'}.mmd`, active.source, 'text/plain;charset=utf-8');
  }, [active]);

  const exportSvg = useCallback(() => {
    if (!active) return;
    downloadFile(`${active.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'diagram'}.svg`, buildDiagramSvg(active.title, graph), 'image/svg+xml;charset=utf-8');
  }, [active, graph]);

  return { diagrams, active, graph, loading, error: actionError ?? error, setActiveId, create, updateActive, remove, exportMmd, exportSvg, reload };
}
