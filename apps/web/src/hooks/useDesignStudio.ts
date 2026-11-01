import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { downloadFile, downloadJson } from '@flexcrew/ui';
import type { DesignNode, DesignNodeKind, DesignRecord } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';

export type { DesignNode, DesignNodeKind };

const DEFAULT_NODES: DesignNode[] = [
  { id: 'hero-frame', name: 'Hero Frame', kind: 'frame', x: 40, y: 32, width: 520, height: 320, fill: '#18181b', textColor: '#ffffff', label: '', radius: 16 },
  { id: 'hero-title', name: 'Headline', kind: 'text', x: 72, y: 68, width: 420, height: 42, fill: 'transparent', textColor: '#f4f4f5', label: 'Build faster with FlexCrew', radius: 0 },
  { id: 'hero-card', name: 'Feature Card', kind: 'card', x: 72, y: 132, width: 456, height: 112, fill: '#27272a', textColor: '#e4e4e7', label: 'Unified Chat, Code, Design & DataHub', radius: 12 },
  { id: 'hero-cta', name: 'Primary CTA', kind: 'button', x: 72, y: 268, width: 168, height: 42, fill: '#6366f1', textColor: '#ffffff', label: 'Get Started', radius: 10 },
];

/** Postgres-backed state and actions for Web Design Studio (`/design`). */
export function useDesignStudio() {
  const api = useApi();
  const { data, loading, error, setData, reload } = useLoader(() => api.listDesigns(), [api]);
  const [design, setDesign] = useState<DesignRecord | null>(null);
  const [nodes, setNodes] = useState<DesignNode[]>(DEFAULT_NODES);
  const [selectedId, setSelectedId] = useState<string>(DEFAULT_NODES[0].id);
  const [zoom, setZoom] = useState(1);
  const [actionError, setActionError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!data) return;
    if (data.length > 0 && !design) {
      setDesign(data[0]);
      setNodes(data[0].nodes);
      setSelectedId(data[0].nodes[0]?.id ?? '');
    }
  }, [data, design]);

  const persist = useCallback((nextNodes: DesignNode[]) => {
    setNodes(nextNodes);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      if (design) {
        void api.updateDesign(design.id, { nodes: nextNodes }).catch((e) => setActionError(errorMessage(e)));
      } else {
        void api.createDesign({ title: 'Untitled Design', nodes: nextNodes })
          .then((created) => { setDesign(created); setData([created]); })
          .catch((e) => setActionError(errorMessage(e)));
      }
    }, 450);
  }, [api, design, setData]);

  const selected = useMemo(() => nodes.find((n) => n.id === selectedId) ?? null, [nodes, selectedId]);

  const addNode = useCallback((kind: DesignNodeKind) => {
    const count = nodes.length + 1;
    const preset: Record<DesignNodeKind, Omit<DesignNode, 'id' | 'name' | 'kind'>> = {
      frame: { x: 60, y: 60, width: 320, height: 200, fill: '#18181b', textColor: '#ffffff', label: '', radius: 14 },
      card: { x: 90, y: 90, width: 240, height: 110, fill: '#27272a', textColor: '#e4e4e7', label: 'Card content', radius: 12 },
      button: { x: 100, y: 140, width: 140, height: 40, fill: '#6366f1', textColor: '#ffffff', label: 'Action', radius: 10 },
      text: { x: 100, y: 100, width: 220, height: 36, fill: 'transparent', textColor: '#f4f4f5', label: 'Heading text', radius: 0 },
    };
    const node: DesignNode = { id: crypto.randomUUID(), name: `${kind[0].toUpperCase()}${kind.slice(1)} ${count}`, kind, ...preset[kind] };
    persist([...nodes, node]);
    setSelectedId(node.id);
  }, [nodes, persist]);

  const updateSelected = useCallback((patch: Partial<DesignNode>) => {
    if (!selected) return;
    persist(nodes.map((n) => n.id === selected.id ? { ...n, ...patch } : n));
  }, [nodes, persist, selected]);

  const removeSelected = useCallback(() => {
    if (!selected) return;
    const next = nodes.filter((n) => n.id !== selected.id);
    persist(next);
    setSelectedId(next[0]?.id ?? '');
  }, [nodes, persist, selected]);

  const exportSvg = useCallback(() => {
    const body = nodes.map((n) => {
      const rect = n.fill !== 'transparent'
        ? `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="${n.radius}" fill="${n.fill}" />`
        : '';
      const txt = n.label
        ? `<text x="${n.x + (n.kind === 'button' ? n.width / 2 : 14)}" y="${n.y + n.height / 2 + 5}" fill="${n.textColor}" font-size="${n.kind === 'text' ? 20 : 14}" font-family="system-ui,sans-serif" text-anchor="${n.kind === 'button' ? 'middle' : 'start'}">${n.label.replace(/</g, '&lt;')}</text>`
        : '';
      return rect + txt;
    }).join('');
    downloadFile('flexcrew-design.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">${body}</svg>`, 'image/svg+xml;charset=utf-8');
  }, [nodes]);

  const exportDesignJson = useCallback(() => {
    downloadJson('flexcrew-design.json', { version: 1, nodes });
  }, [nodes]);

  return { nodes, selected, selectedId, loading, error: actionError ?? error, setSelectedId, zoom, setZoom, addNode, updateSelected, removeSelected, exportSvg, exportDesignJson, reload };
}
