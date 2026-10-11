import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { OFFER_CHECK_INTERVAL_MS, autoFixOffer, pullRequestChatTitle, readOfferAnswer, shouldCheckOffer, writeOfferAnswer } from '../lib/autoFixOffer.js';
import { rememberChatPullRequest } from '../lib/chatPullRequests.js';
import { SessionTitlesContext } from '../contexts/SessionTitlesContext.js';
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
 * the chat opens, when a turn ends, periodically while idle and when the pull request bar changes it; Yes flips the same
 * switch the bar has, and either answer is remembered so the offer does not come back.
 */
export function useAutoFixOffer({ sessionName, enabled, processing }: AutoFixOfferOptions) {
  const [result, setResult] = useState<{ sessionName: string; view: PullRequestView } | null>(null);
  const view = result?.sessionName === sessionName ? result.view : null;
  const [answered, setAnswered] = useState<string | null>(() => readOfferAnswer(sessionName));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requests = useLatestRequest();
  const titles = useContext(SessionTitlesContext);
  const lastCheckedAt = useRef<number | null>(null);
  const checking = useRef<object | null>(null);

  // Another chat: nothing of the previous one's pull request is shown, and its answers in flight are dropped.
  useEffect(() => {
    requests.invalidate();
    lastCheckedAt.current = null;
    checking.current = null;
    setResult(null);
    setAnswered(readOfferAnswer(sessionName));
    setBusy(false);
    setError(null);
  }, [sessionName, requests]);

  useEffect(() => {
    if (processing) {
      requests.invalidate();
      checking.current = null;
    }
  }, [processing, requests]);

  const check = useCallback(async (forced: boolean) => {
    if (busy || checking.current) return;
    const now = Date.now();
    if (!shouldCheckOffer({ enabled, processing, now, lastCheckedAt: lastCheckedAt.current, forced })) return;
    lastCheckedAt.current = now;
    const current = requests.begin();
    const pending = {};
    checking.current = pending;
    try {
      const next = await window.agentApi.pullRequestStatus(sessionName);
      if (!current()) return;
      rememberChatPullRequest(sessionName, next);
      setResult({ sessionName, view: next });
    } catch {
      // No folder, no repository, or the host could not be reached: there is nothing to offer.
      if (current()) setResult(null);
    } finally {
      if (checking.current === pending) checking.current = null;
    }
  }, [busy, enabled, processing, requests, sessionName]);

  // Runs when the chat opens and each time a turn ends (`processing` goes false).
  // A PR opened in a short turn must be discovered even if we checked just before that turn.
  useEffect(() => { void check(true); }, [check]);
  // PRs may also be opened externally while this chat sits idle. A throttle alone never retries.
  useEffect(() => {
    if (!enabled || processing || busy) return;
    const timer = setInterval(() => { void check(false); }, OFFER_CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [busy, check, enabled, processing]);
  useAppCommands(command => { if (command.type === 'pull-request-changed') void check(true); });

  // Renaming uses the same saved title and immediate sidebar refresh as a manual rename.
  useEffect(() => {
    if (!enabled) return;
    const title = pullRequestChatTitle(view, titles.titleFor(sessionName, ''));
    if (title) void titles.rename(sessionName, title);
  }, [enabled, sessionName, titles, view]);

  const answer = useCallback((url: string) => {
    writeOfferAnswer(sessionName, url);
    setAnswered(url);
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
      rememberChatPullRequest(sessionName, next);
      answer(offer.url);
      setResult({ sessionName, view: next });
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
