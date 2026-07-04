import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { ChatMessage } from '../../../shared/types.js';
import { financeConversationMessages } from '../lib/financePresentation.js';
import { useComposerDictation } from './useComposerDictation.js';

interface FinanceAskOptions {
  workspaceId?: string;
  revision?: number;
  agentReady: boolean;
  dirty: boolean;
  busy: boolean;
  processing: boolean;
  messages: ChatMessage[];
  streamText: string;
}

/**
 * Ask-Finance composer state: a question is only sent for a saved, unmodified workspace
 * revision, and a failed send restores the text so nothing typed is lost.
 */
export function useFinanceAsk(options: FinanceAskOptions) {
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const working = pending || options.processing;
  const hasSavedWorkspace = !!options.workspaceId && !!options.revision;
  const canAsk = options.agentReady && hasSavedWorkspace && !options.dirty && !options.busy && !working;
  const messages = useMemo(() => financeConversationMessages(options.messages), [options.messages]);
  const dictation = useComposerDictation({ fieldRef: composer, value: question, setValue: setQuestion, disabled: !canAsk });

  const ask = async (text: string) => {
    const submitted = text.trim();
    if (!canAsk || !submitted) return;
    setPending(true);
    setError('');
    setQuestion('');
    try { await window.agentApi.askFinance(options.workspaceId!, options.revision!, submitted); }
    catch (failure) { setError((failure as Error).message); setQuestion(submitted); }
    finally { setPending(false); composer.current?.focus(); }
  };

  /** Send the composer draft, first waiting for dictation's final phrase. */
  const submitComposer = async () => {
    await ask(await dictation.finish());
  };

  /** Enter sends; Shift+Enter and IME composition insert text instead. */
  const sendOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitComposer();
    }
  };

  return {
    question, setQuestion, error, setError, composer, working, canAsk, hasSavedWorkspace, messages,
    empty: !messages.length && !options.streamText && !working,
    ask, sendOnEnter, submitComposer, dictation,
  };
}
