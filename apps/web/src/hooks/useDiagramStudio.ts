import { useCallback, useEffect, useMemo, useState } from 'react';
import { downloadFile } from '@flexcrew/ui';
import { buildDiagramSvg, parseMermaidPreview } from '../lib/diagramLayout.js';
import type { DiagramRecord } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage, useLoader } from './useAsync.js';
import { useDebouncedSave } from './useDebouncedSave.js';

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

/** Postgres-backed state and actions for Diagram Studio (`/diagram`). */
export function useDiagramStudio() {
  const api = useApi();
  const { data, loading, error, setData, reload } = useLoader(() => api.listDiagrams(), [api]);
  const diagrams = data ?? [];
  const [activeId, setActiveId] = useState<string>('');
  const [actionError, setActionError] = useState<string | null>(null);
  const scheduleSave = useDebouncedSave(
    (v: { id: string; title: string; source: string }) => api.updateDiagram(v.id, { title: v.title, source: v.source }).then(() => undefined),
    (e) => setActionError(errorMessage(e)),
  );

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
    // Send both fields so a title edit followed by a source edit inside the delay loses neither.
    scheduleSave({ id, title: patch.title ?? active.title, source: patch.source ?? active.source }, id);
  }, [active, diagrams, scheduleSave, setData]);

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
