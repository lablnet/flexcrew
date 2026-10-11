import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { autoFixOffer, readOfferAnswer, shouldCheckOffer, writeOfferAnswer } from '../lib/autoFixOffer.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { useAppCommands } from './useAppCommands.js';
import { useLatestRequest } from './useLatestRequest.js';

interface AutoFixOfferOptions {
  sessionName: string;
  /** The chat can have a pull request (a Code chat). */
  enabled: boolean;
  processing: boolean;
}

/**
 * The offer to turn Auto-fix on for the open chat's pull request. It looks the pull request up when
 * the chat opens, when a turn ends and when the pull request bar changes it; Yes flips the same
 * switch the bar has, and either answer is remembered so the offer does not come back.
 */
export function useAutoFixOffer({ sessionName, enabled, processing }: AutoFixOfferOptions) {
  const [view, setView] = useState<PullRequestView | null>(null);
  const [answered, setAnswered] = useState<string | null>(() => readOfferAnswer(sessionName));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requests = useLatestRequest();
  const lastCheckedAt = useRef<number | null>(null);
  const settled = useRef(false);

  // Another chat: nothing of the previous one's pull request is shown, and its answers in flight are dropped.
  useEffect(() => {
    requests.invalidate();
    lastCheckedAt.current = null;
    settled.current = false;
    setView(null);
    setAnswered(readOfferAnswer(sessionName));
    setBusy(false);
    setError(null);
  }, [sessionName, requests]);

  const check = useCallback(async (forced: boolean) => {
    const now = Date.now();
    if (!shouldCheckOffer({ enabled, processing, now, lastCheckedAt: lastCheckedAt.current, settled: settled.current, forced })) return;
    lastCheckedAt.current = now;
    const current = requests.begin();
    try {
      const next = await window.agentApi.pullRequestStatus(sessionName);
      if (!current()) return;
      const known = readOfferAnswer(sessionName);
      settled.current = !!next.pullRequest && next.pullRequest.url === known;
      setView(next);
    } catch {
      // No folder, no repository, or the host could not be reached: there is nothing to offer.
      if (current()) setView(null);
    }
  }, [enabled, processing, requests, sessionName]);

  // Runs when the chat opens and each time a turn ends (`processing` goes false).
  useEffect(() => { void check(false); }, [check]);
  useAppCommands(command => { if (command.type === 'pull-request-changed') void check(true); });

  const answer = useCallback((url: string) => {
    writeOfferAnswer(sessionName, url);
    setAnswered(url);
    settled.current = true;
  }, [sessionName]);

  const offer = useMemo(() => (processing ? null : autoFixOffer(view, answered)), [processing, view, answered]);

  const accept = useCallback(async () => {
    if (!offer || busy) return;
    const current = requests.begin();
    setBusy(true);
    setError(null);
    try {
      const next = await window.agentApi.setPullRequestAutoFix(true, sessionName);
      if (!current()) return;
      answer(offer.url);
      setView(next);
      // The pull request bar, when it is on screen, shows the switch as on.
      dispatchAppCommand({ type: 'pull-request-changed' });
    } catch (problem) {
      if (current()) setError(ipcErrorMessage(problem, 'Auto-fix could not be turned on.'));
    } finally {
      if (current()) setBusy(false);
    }
  }, [answer, busy, offer, requests, sessionName]);

  const dismiss = useCallback(() => { if (offer) answer(offer.url); }, [answer, offer]);

  return { offer, busy, error, accept: useCallback(() => void accept(), [accept]), dismiss };
}
