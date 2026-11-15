import { esc } from './designExport.js';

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

/** Layout constants shared by the exported SVG and the live preview. */
export const DIAGRAM_LAYOUT = { colWidth: 220, rowHeight: 96, maxCols: 3, margin: 40, nodeWidth: 160, nodeHeight: 48 } as const;

export interface DiagramLayout {
  positions: Map<string, { x: number; y: number }>;
  width: number;
  height: number;
}

/** Grid layout of the nodes: top-left corner of every node plus the canvas size. */
export function layoutDiagram(graph: ParsedGraph): DiagramLayout {
  const { colWidth, rowHeight, maxCols, margin } = DIAGRAM_LAYOUT;
  const cols = Math.max(1, Math.min(maxCols, graph.nodes.length));
  const positions = new Map<string, { x: number; y: number }>();
  graph.nodes.forEach((n, idx) => {
    positions.set(n.id, { x: margin + (idx % cols) * colWidth, y: margin + Math.floor(idx / cols) * rowHeight });
  });
  const rows = Math.max(1, Math.ceil(graph.nodes.length / cols));
  return { positions, width: Math.max(480, 2 * margin + cols * colWidth), height: Math.max(260, 2 * margin + rows * rowHeight) };
}

/** Centre of a node's box, where edges attach. */
export const nodeCentre = (pos: { x: number; y: number }): { x: number; y: number } => ({
  x: pos.x + DIAGRAM_LAYOUT.nodeWidth / 2,
  y: pos.y + DIAGRAM_LAYOUT.nodeHeight / 2,
});

/** Standalone SVG of the graph. Every user-supplied string is escaped. */
export function buildDiagramSvg(title: string, graph: ParsedGraph): string {
  const { positions, width, height } = layoutDiagram(graph);
  const { nodeWidth, nodeHeight } = DIAGRAM_LAYOUT;

  const edgeSvg = graph.edges.map((e) => {
    const a = positions.get(e.from);
    const b = positions.get(e.to);
    if (!a || !b) return '';
    const p1 = nodeCentre(a);
    const p2 = nodeCentre(b);
    return `<line x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}" stroke="#6366f1" stroke-width="2" marker-end="url(#arrow)" />${
      e.label ? `<text x="${(p1.x + p2.x) / 2}" y="${(p1.y + p2.y) / 2 - 6}" fill="#a1a1aa" font-size="11" text-anchor="middle">${esc(e.label)}</text>` : ''
    }`;
  }).join('');

  const nodeSvg = graph.nodes.map((n) => {
    const pos = positions.get(n.id)!;
    return `<g transform="translate(${pos.x},${pos.y})"><rect width="${nodeWidth}" height="${nodeHeight}" rx="10" fill="#18181b" stroke="#6366f1" stroke-width="1.5" /><text x="${nodeWidth / 2}" y="29" fill="#f4f4f5" font-size="13" font-family="system-ui,sans-serif" text-anchor="middle">${esc(n.label)}</text></g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}"><defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#6366f1" /></marker></defs><rect width="100%" height="100%" fill="#09090b" rx="12" />${edgeSvg}${nodeSvg}</svg>`;
}
