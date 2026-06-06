import { useState, useCallback } from 'react';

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

export function useChatLayout(): UseChatLayoutReturn {
  const [layoutMode, setLayoutModeState] = useState<ChatLayoutMode>('focus');
  const [activeArtifactUrl, setActiveArtifactUrl] = useState<string | null>(null);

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

