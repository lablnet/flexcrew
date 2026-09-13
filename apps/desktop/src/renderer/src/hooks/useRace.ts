import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RaceOptions, RaceReport } from '../../../shared/types/race.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { useLatestRequest } from './useLatestRequest.js';
import { raceStartProblem, toggleRaceModel } from '../lib/race.js';

const REPORT_REFRESH_MS = 3000;

interface RaceDialogOptions {
  open: boolean;
  /** The chat that is open; when it belongs to a race the dialog shows that race. */
  sessionName: string | undefined;
  onOpenChat: (name: string) => void;
  onRefreshSessions: () => void;
}

/**
 * The race dialog: choose models and a task, start, then compare the candidates and keep one.
 * Every action is a call to the host; the rules are in core and `lib/race.ts`.
 */
export function useRace({ open, sessionName, onOpenChat, onRefreshSessions }: RaceDialogOptions) {
  const [options, setOptions] = useState<RaceOptions | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('');
  const [report, setReport] = useState<RaceReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // A slow report for a race that is no longer the one shown must not replace the newer one.
  const reports = useLatestRequest();
  const loadReport = useCallback(async (id: string) => {
    const current = reports.begin();
    try {
      const next = await window.agentApi.raceReport(id);
      if (current()) setReport(next);
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The race could not be read.'));
    }
  }, [reports]);

  // On opening: show the race the open chat belongs to, otherwise the form.
  useEffect(() => {
    // Closed, or another chat: whatever was being loaded is no longer wanted.
    reports.invalidate();
    if (!open) return;
    let stale = false;
    setError(null);
    void (async () => {
      try {
        const [nextOptions, groups] = await Promise.all([window.agentApi.raceOptions(), window.agentApi.listRaces()]);
        if (stale) return;
        setOptions(nextOptions);
        const mine = groups.find(group => group.candidates.some(candidate => candidate.sessionName === sessionName));
        if (mine) await loadReport(mine.id); else setReport(null);
      } catch (failure) {
        if (!stale) setError(ipcErrorMessage(failure, 'Races are not available right now.'));
      }
    })();
    return () => { stale = true; };
  }, [open, sessionName, loadReport, reports]);

  // While candidates work, keep the comparison current.
  const reportId = report?.group.id;
  const active = report?.candidates.some(candidate => candidate.state !== 'finished' || candidate.testsRunning) === true;
  useEffect(() => {
    if (!open || !reportId || !active) return;
    const timer = window.setInterval(() => void loadReport(reportId), REPORT_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [open, reportId, active, loadReport]);

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const { group } = await window.agentApi.startRace({ models: selected, prompt });
      setPrompt('');
      onRefreshSessions();
      await loadReport(group.id);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The race did not start.'));
      onRefreshSessions();
    } finally {
      setBusy(false);
    }
  }, [selected, prompt, loadReport, onRefreshSessions]);

  const keep = useCallback(async (candidate: string) => {
    if (!reportId) return;
    setBusy(true);
    setError(null);
    try {
      await window.agentApi.keepRaceCandidate(reportId, candidate);
      onRefreshSessions();
      await loadReport(reportId);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'That candidate could not be kept.'));
    } finally {
      setBusy(false);
    }
  }, [reportId, loadReport, onRefreshSessions]);

  /** Run the tests in every finished candidate's worktree; what could not start is shown as the message. */
  const runTests = useCallback(async () => {
    if (!reportId) return;
    setBusy(true);
    setError(null);
    try {
      const problems = await window.agentApi.runRaceTests(reportId);
      if (problems.length) setError(problems.join(' '));
      await loadReport(reportId);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The tests could not be started.'));
    } finally {
      setBusy(false);
    }
  }, [reportId, loadReport]);

  const maxModels = options?.maxModels ?? 4;
  return {
    options,
    selected,
    prompt,
    setPrompt,
    report,
    busy,
    error,
    startProblem: useMemo(() => raceStartProblem(selected, prompt, options?.problem), [selected, prompt, options]),
    toggle: useCallback((model: string) => setSelected(current => toggleRaceModel(current, model, maxModels)), [maxModels]),
    start,
    keep,
    runTests,
    openChat: onOpenChat,
    // An answer still on its way must not bring the old race back.
    newRace: useCallback(() => { reports.invalidate(); setReport(null); setError(null); }, [reports]),
  };
}

export type RaceController = ReturnType<typeof useRace>;
