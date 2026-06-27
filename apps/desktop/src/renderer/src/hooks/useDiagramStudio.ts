import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  validateMermaidSource,
  type DiagramValidationIssue,
} from '@flexcrew/core/services/diagram/mermaidValidator.js';
import type {
  DiagramCanvasPatch,
  DiagramDirection,
  DiagramDocument,
  DiagramExportFormat,
  DiagramLook,
  DiagramPage,
  DiagramTheme,
} from '@flexcrew/core/types/diagram.js';
import {
  exportDiagramPngInRenderer,
  exportStandaloneSvg,
  extractClickedNodeInfo,
  flipMermaidDirection,
  parseMermaidError,
  renderMermaidSvg,
  type ClickedDiagramNode,
  type MermaidRenderErrorInfo,
} from '../lib/mermaidRender.js';
import type { DiagramBlueprint } from '../lib/diagramTemplates.js';
import { useSplitPaneResize } from './useSplitPaneResize.js';

export type DiagramViewMode = 'canvas' | 'split' | 'code';
export type DiagramBackgroundStyle = 'dots' | 'grid' | 'solid';

export interface DiagramExportNotice {
  format: string;
  filePath?: string;
  fileName?: string;
  error?: string;
}

interface UseDiagramStudioOptions {
  document: DiagramDocument | null | undefined;
  processing?: boolean;
  onPatch: (patch: DiagramCanvasPatch) => void | Promise<unknown>;
  onRestoreRevision: (pageId: string | undefined, revisionId: string) => void | Promise<unknown>;
  onExport: (
    format: DiagramExportFormat,
    options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number },
  ) => Promise<string | null>;
  onSendPrompt?: (text: string) => void;
}

export function useDiagramStudio({
  document,
  processing = false,
  onPatch,
  onRestoreRevision,
  onExport,
  onSendPrompt,
}: UseDiagramStudioOptions) {
  const [viewMode, setViewMode] = useState<DiagramViewMode>('split');
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [bgStyle, setBgStyle] = useState<DiagramBackgroundStyle>('dots');
  const [draftSource, setDraftSource] = useState('');
  const [renderedSvg, setRenderedSvg] = useState('');
  const [lastValidSvg, setLastValidSvg] = useState('');
  const [renderError, setRenderError] = useState<MermaidRenderErrorInfo | null>(null);
  const [validationIssues, setValidationIssues] = useState<DiagramValidationIssue[]>([]);
  const [selectedNode, setSelectedNode] = useState<ClickedDiagramNode | null>(null);
  const [focusLine, setFocusLine] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<DiagramExportFormat | null>(null);
  const [exportNotice, setExportNotice] = useState<DiagramExportNotice | null>(null);
  const [copiedKind, setCopiedKind] = useState<'code' | 'png' | null>(null);
  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [viewportEl, setViewportEl] = useState<HTMLDivElement | null>(null);
  const codeSplit = useSplitPaneResize({ initialWidth: 380, minWidth: 220, maxWidth: 820, storageKey: 'flexcrew.split.diagramCode.v1' });

  const dragStartRef = useRef<{
    clientX: number;
    clientY: number;
    panX: number;
    panY: number;
    moved: boolean;
    target: EventTarget | null;
  } | null>(null);
  const [isPanning, setIsPanning] = useState(false);
  const lastSavedRef = useRef<{ pageId: string; source: string }>({ pageId: '', source: '' });
  const patchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatchRef = useRef<DiagramCanvasPatch | null>(null);
  const onPatchRef = useRef(onPatch);
  onPatchRef.current = onPatch;
  const docSessionNameRef = useRef(document?.sessionName);
  docSessionNameRef.current = document?.sessionName;

  const pages: DiagramPage[] = document?.pages ?? [];
  const activePage = useMemo(
    () => (document && document.pages.length > 0 ? (document.pages.find((p) => p.id === document.activePageId) ?? document.pages[0]) : null),
    [document],
  );

  // Sync draftSource when switching tabs or when the agent updates the workbook.
  useEffect(() => {
    if (!activePage) {
      setDraftSource('');
      setRenderedSvg('');
      setLastValidSvg('');
      setRenderError(null);
      setValidationIssues([]);
      return;
    }
    const changedExternal =
      activePage.id !== lastSavedRef.current.pageId ||
      activePage.source !== lastSavedRef.current.source;

    if (changedExternal) {
      lastSavedRef.current = { pageId: activePage.id, source: activePage.source };
      setDraftSource(activePage.source);
      setSelectedNode(null);
      if (!activePage.source.trim()) {
        setRenderedSvg('');
        setLastValidSvg('');
        setRenderError(null);
        setValidationIssues([]);
      }
    }
  }, [activePage?.id, activePage?.source, activePage]);

  // Debounced live Mermaid parse + render with last-valid-SVG fallback.
  useEffect(() => {
    const trimmed = draftSource.trim();
    if (!trimmed) {
      setRenderedSvg('');
      setLastValidSvg('');
      setRenderError(null);
      setValidationIssues([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      const staticIssues = validateMermaidSource(draftSource);
      setValidationIssues(staticIssues);

      const theme = activePage?.theme ?? 'dark';
      const look = activePage?.look ?? 'classic';
      void renderMermaidSvg(draftSource, theme, look)
        .then(({ svg }) => {
          if (cancelled) return;
          setRenderedSvg(svg);
          setLastValidSvg(svg);
          setRenderError(null);
        })
        .catch((err) => {
          if (cancelled) return;
          setRenderError(parseMermaidError(err));
        });
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [draftSource, activePage?.theme, activePage?.look]);

  // Non-passive wheel handler for Ctrl/Cmd + wheel zoom and trackpad/wheel panning.
  useEffect(() => {
    if (!viewportEl) return;

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (e.deltaY === 0) return;
        const step = Math.max(0.05, Math.min(0.25, Math.abs(e.deltaY) * 0.002));
        setScale((prev) => {
          const next = e.deltaY < 0 ? prev + step : prev - step;
          return Math.max(0.2, Math.min(4, Number(next.toFixed(2))));
        });
        return;
      }

      e.preventDefault();
      setPan((prev) => ({
        x: prev.x - e.deltaX,
        y: prev.y - e.deltaY,
      }));
    };

    viewportEl.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      viewportEl.removeEventListener('wheel', handleWheel);
    };
  }, [viewportEl]);

  const updateSource = useCallback(
    (nextSource: string) => {
      setDraftSource(nextSource);
      if (!activePage) return;

      if (patchTimerRef.current) clearTimeout(patchTimerRef.current);
      const targetPageId = activePage.id;
      const patch: DiagramCanvasPatch = {
        targetSessionName: docSessionNameRef.current,
        pageId: targetPageId,
        source: nextSource,
        author: 'user',
        summary: 'Edited in Studio',
      };
      pendingPatchRef.current = patch;
      patchTimerRef.current = setTimeout(() => {
        pendingPatchRef.current = null;
        if (nextSource === lastSavedRef.current.source && targetPageId === lastSavedRef.current.pageId) {
          return;
        }
        lastSavedRef.current = { pageId: targetPageId, source: nextSource };
        void onPatchRef.current(patch);
      }, 450);
    },
    [activePage],
  );

  const flushPendingPatch = useCallback(() => {
    if (patchTimerRef.current) {
      clearTimeout(patchTimerRef.current);
      patchTimerRef.current = null;
    }
    const pending = pendingPatchRef.current;
    pendingPatchRef.current = null;
    if (
      pending &&
      (pending.source !== lastSavedRef.current.source || pending.pageId !== lastSavedRef.current.pageId)
    ) {
      lastSavedRef.current = {
        pageId: pending.pageId ?? '',
        source: pending.source ?? '',
      };
      void onPatchRef.current(pending);
    }
  }, []);

  // Flush any pending debounced code edit on unmount so tab/mode switches never drop work.
  useEffect(() => () => {
    flushPendingPatch();
  }, [flushPendingPatch]);

  const selectPage = useCallback(
    (pageId: string) => {
      flushPendingPatch();
      setSelectedNode(null);
      setHistoryOpen(false);
      void onPatch({ activePageId: pageId });
    },
    [flushPendingPatch, onPatch],
  );

  const addPage = useCallback(() => {
    flushPendingPatch();
    const nextNum = pages.length + 1;
    void onPatch({
      addPage: {
        name: `Diagram ${nextNum}`,
        source: '',
        theme: activePage?.theme ?? 'dark',
        look: activePage?.look ?? 'classic',
      },
      author: 'user',
      summary: 'Added new page',
    });
  }, [flushPendingPatch, pages.length, activePage?.theme, activePage?.look, onPatch]);

  const duplicatePage = useCallback(() => {
    if (!activePage) return;
    flushPendingPatch();
    void onPatch({
      duplicatePageId: activePage.id,
      author: 'user',
      summary: `Duplicated ${activePage.name}`,
    });
  }, [flushPendingPatch, activePage, onPatch]);

  const removePage = useCallback(
    (pageId: string) => {
      if (pages.length <= 1) return;
      flushPendingPatch();
      void onPatch({ removePageIds: [pageId], author: 'user' });
    },
    [flushPendingPatch, pages.length, onPatch],
  );

  const startRenamePage = useCallback((page: DiagramPage) => {
    setRenamingPageId(page.id);
    setRenameValue(page.name);
  }, []);

  const commitRenamePage = useCallback(() => {
    if (!renamingPageId) return;
    const trimmed = renameValue.trim();
    if (trimmed) {
      void onPatch({ pageId: renamingPageId, pageName: trimmed, author: 'user' });
    }
    setRenamingPageId(null);
  }, [renamingPageId, renameValue, onPatch]);

  const setTheme = useCallback(
    (theme: DiagramTheme) => {
      if (!activePage) return;
      void onPatch({ pageId: activePage.id, theme, author: 'user' });
    },
    [activePage, onPatch],
  );

  const setLook = useCallback(
    (look: DiagramLook) => {
      if (!activePage) return;
      void onPatch({ pageId: activePage.id, look, author: 'user' });
    },
    [activePage, onPatch],
  );

  const setDirection = useCallback(
    (direction: DiagramDirection) => {
      if (!activePage) return;
      if (patchTimerRef.current) {
        clearTimeout(patchTimerRef.current);
        patchTimerRef.current = null;
      }
      pendingPatchRef.current = null;
      const flipped = flipMermaidDirection(draftSource, direction);
      setDraftSource(flipped);
      lastSavedRef.current = { pageId: activePage.id, source: flipped };
      void onPatch({
        pageId: activePage.id,
        source: flipped,
        direction,
        author: 'user',
        summary: `Changed direction to ${direction}`,
      });
    },
    [activePage, draftSource, onPatch],
  );

  const canUndo = (activePage?.revisions.length ?? 0) > 1;
  const undo = useCallback(() => {
    if (!activePage || activePage.revisions.length < 2) return;
    const prevRevision = activePage.revisions[activePage.revisions.length - 2];
    void onRestoreRevision(activePage.id, prevRevision.id);
  }, [activePage, onRestoreRevision]);

  const restoreRevision = useCallback(
    (revisionId: string) => {
      if (!activePage) return;
      setHistoryOpen(false);
      void onRestoreRevision(activePage.id, revisionId);
    },
    [activePage, onRestoreRevision],
  );

  const zoomIn = useCallback(() => setScale((s) => Math.min(4, Number((s + 0.15).toFixed(2)))), []);
  const zoomOut = useCallback(() => setScale((s) => Math.max(0.2, Number((s - 0.15).toFixed(2)))), []);
  const resetView = useCallback(() => {
    setScale(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const cycleBgStyle = useCallback(() => {
    setBgStyle((prev) => (prev === 'dots' ? 'grid' : prev === 'grid' ? 'solid' : 'dots'));
  }, []);

  const handleViewportPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.button !== 0) return;
      dragStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
        moved: false,
        target: e.target,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    [pan.x, pan.y],
  );

  const handleViewportPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    const dx = e.clientX - start.clientX;
    const dy = e.clientY - start.clientY;
    if (!start.moved && Math.hypot(dx, dy) > 4) {
      start.moved = true;
      setIsPanning(true);
    }
    if (start.moved) {
      setPan({ x: start.panX + dx, y: start.panY + dy });
    }
  }, []);

  const handleViewportPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const start = dragStartRef.current;
      dragStartRef.current = null;
      setIsPanning(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      if (start && !start.moved) {
        const clickedNode = extractClickedNodeInfo(start.target, draftSource);
        setSelectedNode(clickedNode);
        if (clickedNode?.line) {
          setFocusLine(clickedNode.line);
        }
      }
    },
    [draftSource],
  );

  const copyCode = useCallback(async () => {
    if (!draftSource.trim()) return;
    await navigator.clipboard.writeText(draftSource);
    setCopiedKind('code');
    setTimeout(() => setCopiedKind((c) => (c === 'code' ? null : c)), 1800);
  }, [draftSource]);

  const copyPng = useCallback(async () => {
    if (!activePage || !draftSource.trim()) return;
    flushPendingPatch();
    try {
      const { dataUrl, blob, svg } = await exportDiagramPngInRenderer(
        draftSource,
        activePage.theme,
        activePage.look,
        2,
      );
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      } catch {
        const ok = await window.agentApi.copyDiagramPng({
          pageId: activePage.id,
          pngDataUrl: dataUrl,
          svgMarkup: svg,
          scale: 2,
        });
        if (!ok) {
          throw new Error('Failed to copy PNG to clipboard.');
        }
      }
      setCopiedKind('png');
      setTimeout(() => setCopiedKind((c) => (c === 'png' ? null : c)), 1800);
    } catch (err) {
      setExportNotice({
        format: 'PNG',
        error: err instanceof Error ? err.message : 'Failed to copy PNG to clipboard',
      });
    }
  }, [flushPendingPatch, activePage, draftSource]);

  const exportAs = useCallback(
    async (format: DiagramExportFormat) => {
      setExportOpen(false);
      if (!activePage || exportingFormat) return;
      flushPendingPatch();
      setExportingFormat(format);
      try {
        let exportOptions: {
          pageId?: string;
          svgMarkup?: string;
          pngDataUrl?: string;
          background?: string;
          scale?: number;
        } = {
          pageId: activePage.id,
          scale: 2,
        };

        if (format === 'svg' && !renderError) {
          const standalone = await exportStandaloneSvg(
            draftSource,
            activePage.theme,
            activePage.look,
          );
          exportOptions = { ...exportOptions, svgMarkup: standalone.svg };
        } else if (format === 'png' && !renderError) {
          const png = await exportDiagramPngInRenderer(
            draftSource,
            activePage.theme,
            activePage.look,
            2,
          );
          exportOptions = { ...exportOptions, pngDataUrl: png.dataUrl, svgMarkup: png.svg };
        } else if (format === 'pdf' && !renderError) {
          const standalone = await exportStandaloneSvg(
            draftSource,
            activePage.theme,
            activePage.look,
          );
          exportOptions = { ...exportOptions, svgMarkup: standalone.svg };
        }

        const savedPath = await onExport(format, exportOptions);
        if (!savedPath) return;
        const fileName = savedPath.split(/[/\\]/).pop() || savedPath;
        setExportNotice({
          format: format.toUpperCase(),
          filePath: savedPath,
          fileName,
        });
      } catch (err) {
        setExportNotice({
          format: format.toUpperCase(),
          error: err instanceof Error ? err.message : `Failed to export ${format.toUpperCase()}`,
        });
      } finally {
        setExportingFormat(null);
      }
    },
    [flushPendingPatch, activePage, draftSource, exportingFormat, onExport, renderError],
  );

  const openExportedFile = useCallback(() => {
    if (!exportNotice?.filePath) return;
    void window.agentApi.openPathExternal(exportNotice.filePath);
  }, [exportNotice]);

  const revealExportedFile = useCallback(() => {
    if (!exportNotice?.filePath) return;
    void window.agentApi.showItemInFolder(exportNotice.filePath);
  }, [exportNotice]);

  const dismissExportNotice = useCallback(() => {
    setExportNotice(null);
  }, []);

  const applyBlueprint = useCallback(
    (blueprint: DiagramBlueprint) => {
      if (!activePage) return;
      if (patchTimerRef.current) {
        clearTimeout(patchTimerRef.current);
        patchTimerRef.current = null;
      }
      pendingPatchRef.current = null;
      lastSavedRef.current = { pageId: activePage.id, source: blueprint.source };
      setDraftSource(blueprint.source);
      void onPatch({
        pageId: activePage.id,
        pageName: activePage.source.trim() ? activePage.name : blueprint.title,
        source: blueprint.source,
        author: 'user',
        summary: `Applied ${blueprint.title} blueprint`,
      });
    },
    [activePage, onPatch],
  );

  const fixWithAi = useCallback(() => {
    if (!onSendPrompt || !renderError || processing) return;
    const lineInfo = renderError.line ? ` around line ${renderError.line}` : '';
    onSendPrompt(
      `Please fix the Mermaid syntax error${lineInfo} in page "${activePage?.name ?? 'Diagram'}" (${renderError.message}):\n\n\`\`\`mermaid\n${draftSource}\n\`\`\``,
    );
  }, [onSendPrompt, renderError, processing, activePage?.name, draftSource]);

  const askAboutNode = useCallback(
    (action: 'expand' | 'explain' | 'edit') => {
      if (!onSendPrompt || !selectedNode || processing) return;
      const target = `"${selectedNode.label}" (id: ${selectedNode.id}) on page "${activePage?.name ?? 'Diagram'}"`;
      if (action === 'expand') {
        onSendPrompt(`Expand ${target} into a more detailed subgraph or add a linked detail page showing its internal components.`);
      } else if (action === 'explain') {
        onSendPrompt(`Explain the role and connections of ${target} in this diagram.`);
      } else {
        onSendPrompt(`Update ${target} in the diagram: `);
      }
    },
    [onSendPrompt, selectedNode, processing, activePage?.name],
  );

  const svgToShow = renderedSvg || lastValidSvg;
  const showingStaleFallback = Boolean(renderError && lastValidSvg);
  const canFlipDirection = activePage?.diagramType === 'flowchart' || /^\s*(?:flowchart|graph)\b/im.test(draftSource);
  const orderedRevisions = useMemo(
    () => (activePage?.revisions ? [...activePage.revisions].reverse() : []),
    [activePage?.revisions],
  );

  return {
    pages,
    activePage,
    orderedRevisions,
    viewMode,
    setViewMode,
    scale,
    pan,
    isPanning,
    bgStyle,
    cycleBgStyle,
    draftSource,
    updateSource,
    svgToShow,
    renderError,
    showingStaleFallback,
    validationIssues,
    selectedNode,
    setSelectedNode,
    focusLine,
    historyOpen,
    setHistoryOpen,
    exportOpen,
    setExportOpen,
    exportingFormat,
    exportNotice,
    openExportedFile,
    revealExportedFile,
    dismissExportNotice,
    copiedKind,
    renamingPageId,
    renameValue,
    setRenameValue,
    startRenamePage,
    commitRenamePage,
    cancelRenamePage: () => setRenamingPageId(null),
    selectPage,
    addPage,
    duplicatePage,
    removePage,
    setTheme,
    setLook,
    setDirection,
    canFlipDirection,
    canUndo,
    undo,
    restoreRevision,
    zoomIn,
    zoomOut,
    resetView,
    setViewportEl,
    handleViewportPointerDown,
    handleViewportPointerMove,
    handleViewportPointerUp,
    copyCode,
    copyPng,
    exportAs,
    applyBlueprint,
    fixWithAi,
    askAboutNode,
    codeSplit,
  };
}
