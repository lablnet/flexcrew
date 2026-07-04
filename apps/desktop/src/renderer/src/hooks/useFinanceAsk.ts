import { useCallback, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useQueueingComposer, type ComposerSender, type SendOutcome } from '@flexcrew/ui';
import type { ChatMessage, MessageAttachment } from '../../../shared/types.js';
import { isTurnAlreadyRunning } from '../../../shared/turnErrors.js';
import { financeConversationMessages } from '../lib/financePresentation.js';
import { useDesktopQueue, useDesktopQueueHost, type DesktopQueuedMessage } from '../lib/desktopQueue.js';
import { useComposerDictation } from './useComposerDictation.js';

interface FinanceAskOptions {
  sessionName: string;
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
 * Ask-Finance composer state. Questions go through the app's message queue, so more can be
 * written while Finance is answering. Each one is sent only for a saved, unmodified workspace
 * revision: while the workspace is unsaved or loading, waiting questions are held, not lost.
 */
export function useFinanceAsk(options: FinanceAskOptions) {
  const [question, setQuestion] = useState('');
  const [error, setError] = useState('');
  const composer = useRef<HTMLTextAreaElement>(null);
  const queue = useDesktopQueue();
  const { sessionName, workspaceId, revision } = options;
  const working = options.processing;
  const hasSavedWorkspace = !!workspaceId && !!revision;
  const canAsk = options.agentReady && hasSavedWorkspace && !options.dirty && !options.busy;
  const messages = useMemo(() => financeConversationMessages(options.messages), [options.messages]);
  const dictation = useComposerDictation({ fieldRef: composer, value: question, setValue: setQuestion, disabled: !canAsk || working });

  // Finance binds the exact saved revision to each question, so it sends through its own channel.
  useDesktopQueueHost(useMemo(() => {
    if (!options.agentReady) return null;
    return {
      chatId: sessionName,
      busy: !canAsk,
      send: async (message: DesktopQueuedMessage): Promise<SendOutcome> => {
        try {
          await window.agentApi.askFinance(workspaceId!, revision!, message.text);
          return 'started';
        } catch (failure) {
          // A stopped answer can still be winding down; the queue offers the question again.
          if (isTurnAlreadyRunning(failure)) return 'busy';
          throw failure;
        }
      },
    };
  }, [options.agentReady, sessionName, canAsk, workspaceId, revision]));

  const ask = (text: string) => {
    if (!canAsk) return false;
    setError('');
    return queue.submit(text);
  };

  /** Send the composer draft (through `sender` when given), first waiting for dictation's final phrase. */
  const submitComposer = useCallback(async (sender?: ComposerSender<MessageAttachment>) => {
    if (!canAsk) return;
    const text = (await dictation.finish()).trim();
    if (!text) return;
    setError('');
    if ((sender ?? queue.submit)(text, []) === false) return;
    setQuestion('');
    composer.current?.focus();
  }, [canAsk, dictation.finish, queue.submit]);

  /** Enter sends or queues; Shift+Enter and IME composition insert text instead. */
  const sendOnEnter = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitComposer();
    }
  }, [submitComposer]);

  const queueing = useQueueingComposer({
    queue,
    setText: setQuestion,
    submit: submitComposer,
    baseKeyDown: sendOnEnter,
    focus: () => composer.current?.focus(),
  });

  return {
    question, setQuestion, error, setError, composer, working, canAsk, hasSavedWorkspace, messages,
    empty: !messages.length && !options.streamText && !working,
    ask, sendOnEnter: queueing.onKeyDown, submitComposer, dictation, queue, queueing,
  };
}
