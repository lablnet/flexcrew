import { useCallback, useEffect, useRef, useState, type Ref } from 'react';
import type {
  BrowserControl,
  BrowserTabAction,
  DataHubBrowserState,
} from '@flexcrew/core/types/datahubBrowser.js';
import { useDataHubBrowserViewport, type DataHubBrowserHandle } from './useDataHubBrowserViewport.js';
import { dataHubErrorMessage } from '../lib/datahubErrors.js';

interface BrowserPanelOptions {
  sessionName: string;
  covered?: boolean;
  /** Temporarily hide the attached page (menus, drags) without detaching it. */
  occluded?: boolean;
  browserRef?: Ref<DataHubBrowserHandle>;
  onBrowserFocusChange?: (waiting: boolean) => void;
}

export function useDataHubBrowserPanel({ sessionName, covered = false, occluded = false, browserRef, onBrowserFocusChange }: BrowserPanelOptions) {
  const [state, setState] = useState<DataHubBrowserState | null>(null);
  const [url, setUrlState] = useState('');
  /** While the user edits the address bar, page updates must not overwrite their typing. */
  const editingUrl = useRef(false);
  const setUrl = setUrlState;
  /** Mirror the page's URL into the address bar unless the user is typing in it. */
  const syncUrl = (next: string) => {
    if (!editingUrl.current) setUrlState(next);
  };
  const setEditingUrl = useCallback((editing: boolean) => {
    editingUrl.current = editing;
  }, []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const { placeholder, measure, refreshBounds, prepareRun } = useDataHubBrowserViewport({
    sessionName,
    covered,
    occluded,
    showPreview,
    setShowPreview,
    setError,
    browserRef,
  });
  useEffect(() => {
    onBrowserFocusChange?.(!!state?.handoff || builderOpen);
  }, [!!state?.handoff, builderOpen, onBrowserFocusChange]);
  const current = useRef(sessionName);
  current.current = sessionName;

  useEffect(() => {
    let mounted = true;
    setBuilderOpen(false);
    setState(null);
    setUrl('');
    setError('');
    setShowPreview(false);
    /** Reload browser state after chat activation and acknowledge its current viewport bounds. */
    const refresh = () => {
      void window.agentApi
        .dataHubBrowserState(sessionName)
        .then((next) => {
          if (!mounted || current.current !== sessionName || !next) return;
          setState(next);
          syncUrl(next.url);
          setError('');
          refreshBounds();
        })
        .catch((e) => {
          if (mounted) setError(String(e));
        });
    };

    refresh();
    const unsubscribeBrowser = window.agentApi.onDataHubBrowserState((next) => {
      if (next.sessionName !== current.current || !mounted) return;
      setState(next);
      syncUrl(next.url);
      if (!next.paused && !next.error) setError('');
    });
    // Boot temporarily has no active agent during mode/session reinitialization. The pane is
    // hosted by DataHub, Cowork and Code, so any agent state for this chat triggers a refresh.
    const unsubscribeAgent = window.agentApi.onState((next) => {
      if (next.sessionName === sessionName) refresh();
    });
    return () => {
      mounted = false;
      unsubscribeBrowser();
      unsubscribeAgent();
    };
  }, [sessionName]);
  useEffect(() => {
    measure();
  }, [state?.open, measure]);

  /** Run a user browser action with local busy/error state and a final bounds refresh. Never rejects. */
  const perform = useCallback(
    async (action: () => Promise<unknown>) => {
      setError('');
      setBusy(true);
      try {
        await action();
      } catch (e) {
        setError(dataHubErrorMessage(e));
      } finally {
        setBusy(false);
        measure();
      }
    },
    [measure]
  );
  /** Dispatch one explicit browser UI control through the common action lifecycle. */
  const control = useCallback(
    (action: BrowserControl) =>
      void perform(() => window.agentApi.dataHubBrowserControl(sessionName, action)),
    [perform, sessionName]
  );
  /** Open, select or close a tab after restoring the viewport, through the common action lifecycle. */
  const tabAction = useCallback(
    (input: BrowserTabAction) => {
      setShowPreview(false);
      void perform(async () => {
        await prepareRun();
        await window.agentApi.dataHubBrowserTab(sessionName, input);
      });
    },
    [perform, prepareRun, sessionName]
  );
  const openTab = useCallback(() => tabAction({ action: 'new' }), [tabAction]);
  return {
    state, url, setUrl, error, busy, showPreview, setShowPreview, builderOpen, setBuilderOpen,
    placeholder, prepareRun, perform, control, tabAction, openTab, setEditingUrl,
  };
}
