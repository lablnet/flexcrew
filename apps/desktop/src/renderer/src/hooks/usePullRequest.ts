import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { useLatestRequest } from './useLatestRequest.js';
import { useAppCommands } from './useAppCommands.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { isOpenablePullRequestUrl, pullRequestBarModel } from '../lib/pullRequest.js';
import { otherChatPullRequests } from '../lib/chatPullRequests.js';
import { useChatPullRequestLists } from './useChatPullRequests.js';

interface PullRequestOptions {
  /** The Changes view is open for a Code chat. */
  active: boolean;
  sessionName: string | undefined;
}

/**
 * The pull-request bar of the Changes view: loads the status, holds the create form, and calls
 * the host for every action. Nothing here pushes or merges by itself; each call is a click.
 */
export function usePullRequest({ active, sessionName }: PullRequestOptions) {
  const [view, setView] = useState<PullRequestView | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<{ title: string; body: string; draft: boolean } | null>(null);
  // An answer for the chat that was open before, or older than a newer check, is not shown.
  // Separate trackers: a background refresh must not invalidate an action in flight (that would leave `busy` set).
  const requests = useLatestRequest();
  const runs = useLatestRequest();

  const run = useCallback(async (action: (isCurrent: () => boolean) => Promise<PullRequestView | void>, failure: string, announce = false) => {
    const current = runs.begin();
    setBusy(true);
    setError(null);
    try {
      const next = await action(current);
      if (current() && next) setView(next);
      // The offer in the chat reads the pull request again (it may be new, or Auto-fix may have changed).
      if (current() && next && announce) dispatchAppCommand({ type: 'pull-request-changed' });
    } catch (problem) {
      if (current()) setError(ipcErrorMessage(problem, failure));
    } finally {
      if (current()) setBusy(false);
    }
  }, [runs, sessionName]);

  const refresh = useCallback(async () => {
    const current = requests.begin();
    setLoading(true);
    setError(null);
    try {
      const next = await window.agentApi.pullRequestStatus(sessionName);
      if (current()) setView(next);
    } catch (problem) {
      if (!current()) return;
      setView(null);
      setError(ipcErrorMessage(problem, 'The pull request could not be checked.'));
    } finally {
      if (current()) setLoading(false);
    }
  }, [requests, sessionName]);

  // The reset runs first: it invalidates older answers, then the refresh below starts a new one that stays valid.
  useEffect(() => { requests.invalidate(); runs.invalidate(); setView(null); setForm(null); setError(null); setBusy(false); setLoading(false); }, [sessionName, requests, runs]);
  useEffect(() => { if (active) void refresh(); }, [active, refresh, sessionName]);

  // The offer in the chat turned Auto-fix on: the bar shows the switch as it is now.
  useAppCommands(command => { if (command.type === 'pull-request-changed' && active && !busy) void refresh(); });

  const startCreate = useCallback(() => void run(async isCurrent => {
    const suggestion = await window.agentApi.suggestPullRequest();
    if (isCurrent()) setForm({ ...suggestion, draft: false });
  }, 'A title could not be suggested.'), [run]);

  /** Fill the open form with the assistant's draft; what the user typed is replaced only by this click. */
  const draftWithAssistant = useCallback(() => void run(async isCurrent => {
    const draft = await window.agentApi.draftPullRequest();
    // The chat may have changed while the assistant wrote: its draft must not fill another chat's form.
    if (!isCurrent()) return;
    setForm(current => (current ? { ...current, title: draft.title, body: draft.body } : current));
    if (!draft.fromModel) setError('The assistant could not write a draft, so this one comes from the commits.');
  }, 'The draft could not be written.'), [run]);

  const submit = useCallback(() => {
    if (!form) return;
    void run(async isCurrent => {
      const { view: next } = await window.agentApi.createPullRequest(form, sessionName);
      if (isCurrent()) setForm(null);
      return next;
    }, 'The pull request was not created.', true);
  }, [form, run, sessionName]);

  const lists = useChatPullRequestLists();
  const chatList = sessionName ? lists.get(sessionName) : undefined;
  return {
    model: useMemo(() => pullRequestBarModel(view, loading), [view, loading]),
    /** The chat's other pull requests (earlier branches, linked ones). */
    others: useMemo(() => otherChatPullRequests(chatList, view?.pullRequest?.url), [chatList, view]),
    openOther: useCallback((url: string) => {
      if (!sessionName) return;
      window.agentApi.openChatPullRequest(sessionName, url).catch((problem: unknown) => setError(ipcErrorMessage(problem, 'The pull request could not be opened.')));
    }, [sessionName]),
    autoFix: view?.autoFix === true,
    busy,
    error,
    form,
    setForm,
    refresh,
    startCreate,
    draftWithAssistant,
    cancelCreate: useCallback(() => setForm(null), []),
    submit,
    toggleAutoFix: useCallback(() => void run(() => window.agentApi.setPullRequestAutoFix(!(view?.autoFix === true), sessionName), 'Auto-fix could not be changed.', true), [run, view, sessionName]),
    chooseHostKind: useCallback((host: string, kind: string) => void run(() => window.agentApi.setPullRequestHostKind(host, kind), 'That answer could not be saved.'), [run]),
    saveToken: useCallback((kind: string, host: string, token: string) => void run(() => window.agentApi.savePullRequestToken(kind, host, token), 'The token could not be saved.'), [run]),
    mergeWhenReady: useCallback(() => void run(() => window.agentApi.mergePullRequestWhenReady(sessionName), 'Merge when ready could not be turned on.'), [run, sessionName]),
    openLink: useCallback((url: string) => { if (isOpenablePullRequestUrl(url)) window.open(url, '_blank', 'noopener'); }, []),
  };
}

export type PullRequestController = ReturnType<typeof usePullRequest>;
