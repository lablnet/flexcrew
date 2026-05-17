import { useEffect, useRef, useState, type Ref } from 'react';
import type { BrowserControl, DataHubBrowserState } from '@flexcrew/core/types/datahubBrowser.js';
import { useDataHubBrowserViewport, type DataHubBrowserHandle } from './useDataHubBrowserViewport.js';
import { dataHubErrorMessage } from '../lib/datahubErrors.js';

interface BrowserPanelOptions {
  sessionName: string;
  covered?: boolean;
  browserRef?: Ref<DataHubBrowserHandle>;
  onBrowserFocusChange?: (waiting: boolean) => void;
}

export function useDataHubBrowserPanel({ sessionName, covered = false, browserRef, onBrowserFocusChange }: BrowserPanelOptions) {
  const [state, setState] = useState<DataHubBrowserState | null>(null);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [builderOpen, setBuilderOpen] = useState(false);
  const { placeholder, measure, refreshBounds, prepareRun } = useDataHubBrowserViewport({
    sessionName,
    covered,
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
          setUrl(next.url);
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
      setUrl(next.url);
      if (!next.paused && !next.error) setError('');
    });
    // Boot temporarily has no active agent during mode/session reinitialization.
    const unsubscribeAgent = window.agentApi.onState((next) => {
      if (next.agentMode === 'datahub' && next.sessionName === sessionName) refresh();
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

  /** Run a user browser action with local busy/error state and a final bounds refresh. */
  const perform = async (action: () => Promise<unknown>) => {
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
  };
  /** Dispatch one explicit browser UI control through the common action lifecycle. */
  const control = (action: BrowserControl) =>
    void perform(() => window.agentApi.dataHubBrowserControl(sessionName, action));
  return {
    state, url, setUrl, error, busy, showPreview, setShowPreview, builderOpen, setBuilderOpen,
    placeholder, prepareRun, perform, control,
  };
}
