import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMessageQueueApi } from '@flexcrew/ui';
import { fixAllFindingsMessage, fixFindingMessage, type Finding } from '@flexcrew/core/services/review/findings.js';
import type { OfferedTestCommand } from '@flexcrew/core/services/testing/testCommands.js';
import type { TestRunState } from '@flexcrew/core/services/testing/testRunManager.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { resolveFailurePath, testRunView } from '../lib/testRuns.js';
import { useFileViewer } from '../contexts/FileViewerContext.js';

/**
 * The Tests pane of the open Code chat: which commands the project offers, the last run and its
 * failures. Running is the user's click; "Fix" sends an ordinary message through the chat's queue,
 * exactly as typed. Only the open chat's events are shown.
 */
export function useTestRun({ sessionName, root }: { sessionName: string | undefined; root: string | null | undefined }) {
  const queue = useMessageQueueApi();
  const { openFile } = useFileViewer();
  const [commands, setCommands] = useState<OfferedTestCommand[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [state, setState] = useState<TestRunState | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState(null);
    setError(null);
    setSelected(undefined);
    void (async () => {
      try {
        const [offered, current] = await Promise.all([window.agentApi.testCommands(), window.agentApi.testRunState()]);
        if (cancelled) return;
        setCommands(offered.commands);
        setProblem(offered.problem ?? null);
        setState(current.owner === sessionName && current.status !== 'idle' ? current : null);
      } catch (failure) {
        if (!cancelled) setProblem(ipcErrorMessage(failure, 'The test commands could not be read.'));
      }
    })();
    const off = window.agentApi.onTestRunEvent(event => { if (event.owner === sessionName) setState(event); });
    return () => { cancelled = true; off(); };
  }, [sessionName, root]);

  const chosen = selected ?? commands[0]?.name;
  const view = useMemo(() => testRunView(state, commands.length > 0), [state, commands.length]);

  const run = useCallback(async (failure?: number) => {
    setError(null);
    try {
      setState(await window.agentApi.runTests(chosen, failure));
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The tests could not be started.'));
    }
  }, [chosen]);

  const stop = useCallback(async () => {
    try {
      setState(await window.agentApi.stopTests());
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The tests could not be stopped.'));
    }
  }, []);

  return {
    commands,
    problem,
    chosen,
    choose: setSelected,
    view,
    error,
    run,
    /** Run only the failed test at this position of the last run. */
    runOne: useCallback((index: number) => run(index), [run]),
    stop,
    fix: useCallback((finding: Finding) => queue.submit(fixFindingMessage(finding)), [queue]),
    fixAll: useCallback(() => { if (view.failures.length) queue.submit(fixAllFindingsMessage(view.failures)); }, [queue, view.failures]),
    /** Open the file of a failed test; only a file inside the project folder can be opened. */
    openFailure: useCallback((finding: Finding) => {
      const path = resolveFailurePath(root, finding.file);
      if (path) openFile(path);
    }, [root, openFile]),
    canOpen: useCallback((finding: Finding) => resolveFailurePath(root, finding.file) !== null, [root]),
  };
}
