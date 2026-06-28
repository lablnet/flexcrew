import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type Ref,
} from 'react';

export interface DataHubBrowserHandle {
  prepareRun(): Promise<void>;
}
interface ViewportOptions {
  sessionName: string;
  covered: boolean;
  /** Hide the page for a moment (a menu or drag over it) while keeping it attached. */
  occluded?: boolean;
  showPreview: boolean;
  setShowPreview: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  browserRef?: Ref<DataHubBrowserHandle>;
}
/**
 * Synchronize DOM geometry with the native WebContentsView and await reattachment before runs.
 * Changing observers must not detach the pane: only session disposal explicitly sends null bounds.
 */
export function useDataHubBrowserViewport({
  sessionName,
  covered,
  occluded = false,
  showPreview,
  setShowPreview,
  setError,
  browserRef,
}: ViewportOptions) {
  /**
   * Covering the pane (a dialog, a collapsed panel, the records preview) or a
   * transient overlay only hides the page in the main process. The page stays
   * attached at its last size, so the agent keeps working and is never paused by it;
   * only closing the pane or switching chats detaches it.
   */
  const hidden = occluded || covered || showPreview;
  useEffect(() => {
    if (!hidden) return;
    void window.agentApi.dataHubBrowserOcclude?.(sessionName, true).catch(() => {});
    return () => {
      void window.agentApi.dataHubBrowserOcclude?.(sessionName, false).catch(() => {});
    };
  }, [hidden, sessionName]);
  const placeholder = useRef<HTMLDivElement>(null);
  const [prepareVersion, setPrepareVersion] = useState(0);
  const pendingRuns = useRef<Array<{ resolve: () => void; reject: (error: unknown) => void }>>([]);
  /** Reattach the actual page before a run or a human selection session. */
  const prepareRun = useCallback(
    () =>
      new Promise<void>((resolve, reject) => {
        pendingRuns.current.push({ resolve, reject });
        setShowPreview(false);
        setPrepareVersion((version) => version + 1);
      }),
    [setShowPreview]
  );
  useImperativeHandle(browserRef, () => ({ prepareRun }), [prepareRun]);
  // Wait until the browser viewport replaces the preview before allowing execution.
  useLayoutEffect(() => {
    const requests = pendingRuns.current.splice(0);
    if (!requests.length) return;
    const rect = placeholder.current?.getBoundingClientRect();
    if (!rect || covered) {
      requests.forEach((request) =>
        request.reject(new Error('Show the browser pane before running a template.'))
      );
      return;
    }
    void window.agentApi
      .dataHubBrowserBounds(sessionName, {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      })
      .then((next) => {
        if (!next) throw new Error('The DataHub chat is still opening. Try again shortly.');
        requests.forEach((request) => request.resolve());
      })
      .catch((error) => requests.forEach((request) => request.reject(error)));
  }, [prepareVersion, covered, showPreview, sessionName]);
  const lastBounds = useRef('');
  /**
   * Report only changed bounds. While covered/previewed the placeholder may be
   * collapsed, so keep the last real bounds instead of shrinking the page.
   */
  const measure = useCallback(() => {
    const rect = placeholder.current?.getBoundingClientRect();
    if (!rect || covered || showPreview) return;
    const bounds = { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    const key = JSON.stringify([sessionName, bounds]);
    if (lastBounds.current === key) return;
    lastBounds.current = key;
    void window.agentApi.dataHubBrowserBounds(sessionName, bounds).catch((e) => {
      lastBounds.current = '';
      setError(String(e));
    });
  }, [sessionName, covered, showPreview]);

  useEffect(() => {
    measure();
    const observer = new ResizeObserver(measure);
    if (placeholder.current) observer.observe(placeholder.current);
    window.addEventListener('resize', measure);
    document.addEventListener('visibilitychange', measure);
    // Layout can move without the placeholder itself resizing (sidebar, window zoom).
    const timer = window.setInterval(measure, 500);
    return () => {
      lastBounds.current = '';
      observer.disconnect();
      window.removeEventListener('resize', measure);
      document.removeEventListener('visibilitychange', measure);
      clearInterval(timer);
    };
  }, [measure, sessionName]);
  useEffect(
    () => () => {
      pendingRuns.current
        .splice(0)
        .forEach((request) => request.reject(new Error('Browser pane closed.')));
      void window.agentApi.dataHubBrowserBounds(sessionName, null).catch(() => {});
    },
    [sessionName]
  );

  // Callers keep refreshBounds in long-lived effects, so it must always call the latest
  // measure (which changes with covered/showPreview), not the one from the first render.
  const measureRef = useRef(measure);
  measureRef.current = measure;
  /** Force an acknowledgement after a session/mode refresh even when dimensions are unchanged. */
  const refreshBounds = useCallback(() => {
    lastBounds.current = '';
    measureRef.current();
  }, []);
  return { placeholder, measure, refreshBounds, prepareRun };
}
