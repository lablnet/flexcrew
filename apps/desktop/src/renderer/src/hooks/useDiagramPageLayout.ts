import { useCallback, useEffect, useState } from 'react';
import { useSplitPaneResize } from './useSplitPaneResize.js';

/** Headless layout state controller for DiagramPage (panel visibility, fullscreen, and split sizing). */
export function useDiagramPageLayout() {
  const [chatOpen, setChatOpen] = useState(true);
  const [studioOpen, setStudioOpen] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const chatSplit = useSplitPaneResize({ initialWidth: 380, minWidth: 280, maxWidth: 640, storageKey: 'flexcrew.split.diagramChat.v1' });

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  const hideChat = useCallback(() => {
    setChatOpen(false);
    setStudioOpen(true);
  }, []);

  const hideStudio = useCallback(() => {
    setStudioOpen(false);
    setChatOpen(true);
  }, []);

  const toggleChat = useCallback(() => {
    setChatOpen((open) => !open);
  }, []);

  const showStudio = useCallback(() => {
    setStudioOpen(true);
  }, []);

  const openFullscreen = useCallback(() => {
    setFullscreen(true);
  }, []);

  const closeFullscreen = useCallback(() => {
    setFullscreen(false);
  }, []);

  return {
    chatOpen,
    studioOpen,
    fullscreen,
    chatSplit,
    hideChat,
    hideStudio,
    toggleChat,
    showStudio,
    openFullscreen,
    closeFullscreen,
  };
}
