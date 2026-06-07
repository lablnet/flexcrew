import type { DeliverableFile } from '../../../shared/types/chat.js';
import { useState, useCallback, useEffect, useRef } from 'react';

export type ChatLayoutMode = 'focus' | 'split-preview' | 'split-inspector' | 'three-pane';

export interface UseChatLayoutReturn {
  layoutMode: ChatLayoutMode;
  setLayoutMode: (mode: ChatLayoutMode) => void;
  showPreview: boolean;
  togglePreview: () => void;
  showInspector: boolean;
  toggleInspector: () => void;
  activeArtifactUrl: string | null;
  setActiveArtifactUrl: (url: string | null) => void;
}

export function useChatLayout(deliverables: DeliverableFile[] = [], scope = ''): UseChatLayoutReturn {
  const [layoutMode, setLayoutModeState] = useState<ChatLayoutMode>('focus');
  const [activeArtifactUrl, setActiveArtifactUrl] = useState<string | null>(null);

  const previous = useRef({ scope, paths: new Set(deliverables.map(file => file.path)) });
  useEffect(() => {
    const prior = previous.current;
    if (prior.scope !== scope) setActiveArtifactUrl(null);
    else {
      const added = deliverables.filter(file => !prior.paths.has(file.path));
      const selected = added.find(file => file.purpose !== 'preview') ?? added[0];
      if (selected) setActiveArtifactUrl(selected.path);
      else setActiveArtifactUrl(current => current && deliverables.some(file => file.path === current) ? current : null);
    }
    previous.current = { scope, paths: new Set(deliverables.map(file => file.path)) };
  }, [deliverables, scope]);

  const showPreview = layoutMode === 'split-preview' || layoutMode === 'three-pane';
  const showInspector = layoutMode === 'split-inspector' || layoutMode === 'three-pane';

  const setLayoutMode = useCallback((mode: ChatLayoutMode) => {
    setLayoutModeState(mode);
  }, []);

  const togglePreview = useCallback(() => {
    setLayoutModeState((prev) => {
      if (prev === 'split-preview') return 'focus';
      if (prev === 'three-pane') return 'split-inspector';
      if (prev === 'split-inspector') return 'three-pane';
      return 'split-preview';
    });
  }, []);

  const toggleInspector = useCallback(() => {
    setLayoutModeState((prev) => {
      if (prev === 'split-inspector') return 'focus';
      if (prev === 'three-pane') return 'split-preview';
      if (prev === 'split-preview') return 'three-pane';
      return 'split-inspector';
    });
  }, []);

  return {
    layoutMode,
    setLayoutMode,
    showPreview,
    togglePreview,
    showInspector,
    toggleInspector,
    activeArtifactUrl,
    setActiveArtifactUrl,
  };
}

