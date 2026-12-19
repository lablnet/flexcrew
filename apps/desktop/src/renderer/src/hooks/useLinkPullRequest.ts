import { useState } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** The "Link pull request" dialog of a chat: its target, the typed address and the outcome. */
export function useLinkPullRequest() {
  const [target, setTarget] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (sessionName: string) => { setTarget(sessionName); setText(''); setError(null); };
  const close = () => { if (!busy) setTarget(null); };
  const submit = async () => {
    if (!target || !text.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      await window.agentApi.linkChatPullRequest(target, text.trim());
      setTarget(null);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The pull request could not be linked.'));
    } finally {
      setBusy(false);
    }
  };
  return { target, text, setText, busy, error, open, close, submit, canSubmit: text.trim().length > 0 && !busy };
}

export type LinkPullRequestState = ReturnType<typeof useLinkPullRequest>;
