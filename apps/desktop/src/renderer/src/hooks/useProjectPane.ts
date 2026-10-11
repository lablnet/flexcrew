import { useEffect, useState } from 'react';
import type { SymbolHit } from '@flexcrew/core/services/codeIndex/types.js';
import { useFileViewer } from '../contexts/FileViewerContext.js';
import { absolutePath, controls as controlsOf, coverageRows, stateView, updatedText } from '../lib/codeIndexView.js';
import { useCodeIndex } from './useCodeIndex.js';
import { useCodeIndexSearch } from './useCodeIndexSearch.js';

const CLOCK_MS = 30_000;

/** Everything the project pane shows and does, so the pane itself only lays it out. */
export function useProjectPane(sessionName: string | undefined, visible: boolean) {
  const index = useCodeIndex(sessionName, visible);
  const { openFile } = useFileViewer();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!visible) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, [visible]);
  const status = index.status;
  const available = status ? controlsOf(status, index.busy) : undefined;
  const search = useCodeIndexSearch(sessionName, !!available?.canSearch, status?.updatedAt);
  return {
    ...index,
    state: status ? stateView(status) : undefined,
    updated: status ? updatedText(status.updatedAt, now) : '',
    controls: available,
    coverage: status ? coverageRows(status.languages) : [],
    search,
    /** Show a found symbol: its file opens in the file pane. */
    open: (hit: SymbolHit) => { if (status) openFile(absolutePath(status.root, hit.path)); },
  };
}
