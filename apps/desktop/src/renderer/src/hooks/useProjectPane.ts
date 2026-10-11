import { useEffect, useMemo, useState } from 'react';
import type { SymbolHit } from '@flexcrew/core/services/codeIndex/types.js';
import { useFileViewer } from '../contexts/FileViewerContext.js';
import { absolutePath, controls as controlsOf, coverageRows, problemsView, stateView, updatedText } from '../lib/codeIndexView.js';
import { useCodeIndex } from './useCodeIndex.js';
import { useCodeIndexSearch } from './useCodeIndexSearch.js';

const CLOCK_MS = 30_000;

/** Everything the project pane shows and does, so the pane itself only lays it out. */
export function useProjectPane(sessionName: string | undefined, visible: boolean) {
  const index = useCodeIndex(sessionName, visible);
  const { openFile } = useFileViewer();
  const [now, setNow] = useState(() => Date.now());
  const status = index.status;
  const shouldTick = visible && status?.state === 'ready' && !!status.updatedAt;
  useEffect(() => {
    if (!shouldTick) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, [shouldTick]);
  const available = status ? controlsOf(status, index.busy) : undefined;
  const languageIds = useMemo(() => status?.languages.map(language => language.id) ?? [], [status?.languages]);
  const search = useCodeIndexSearch(sessionName, !!available?.canSearch, status?.updatedAt, languageIds);
  return {
    ...index,
    state: status ? stateView(status) : undefined,
    updated: status ? updatedText(status.updatedAt, now) : '',
    controls: available,
    coverage: status ? coverageRows(status.languages) : [],
    problems: status ? problemsView(status) : null,
    search,
    /** Show a found symbol: its file opens in the file pane. */
    open: (hit: SymbolHit) => { if (status) openFile(absolutePath(status.root, hit.path)); },
  };
}
