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
  showPreview,
  setShowPreview,
  setError,
  browserRef,
}: ViewportOptions) {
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
  /** Report only changed bounds and detach the native view while its panel is covered/previewed. */
  const measure = useCallback(() => {
    const rect = placeholder.current?.getBoundingClientRect();
    if (!rect) return;
    const bounds =
      covered || showPreview
        ? null
        : { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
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

  /** Force an acknowledgement after a session/mode refresh even when dimensions are unchanged. */
  const refreshBounds = () => {
    lastBounds.current = '';
    measure();
  };
  return { placeholder, measure, refreshBounds, prepareRun };
}
