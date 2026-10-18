import { useCallback, useEffect, useRef } from 'react';

/** What a Monaco editor (or diff editor) offers to be laid out again. */
interface Layoutable { layout(): void }

/**
 * Keeps a Monaco editor the size of its container when the container is drawn in a window of its
 * own (a popped-out pane). Monaco's `automaticLayout` watches size with the main window's observer,
 * which never hears about elements in another window, so the editor would stay at the size it had
 * when it opened. Here the container is watched with its own window's observer. In the main window
 * `automaticLayout` already does the work and this does nothing.
 */
export function useEditorLayout() {
  const container = useRef<HTMLDivElement | null>(null);
  const editor = useRef<Layoutable | null>(null);
  useEffect(() => {
    const element = container.current;
    const ownWindow = element?.ownerDocument.defaultView;
    if (!element || !ownWindow || ownWindow === window) return;
    const observer = new ownWindow.ResizeObserver(() => editor.current?.layout());
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const onMount = useCallback((mounted: Layoutable) => { editor.current = mounted; }, []);
  return { container, onMount };
}
