import { useCallback, useEffect, useRef, useState } from 'react';
import type { useSideChat } from './useSideChat.js';
import { useComposerDictation } from './useComposerDictation.js';

type SideChat = ReturnType<typeof useSideChat>;

/**
 * Side Chat composer: draft text, dictation, and submit. Submitting waits for dictation's
 * final phrase; a failed send restores the question so nothing typed or spoken is lost.
 */
export function useSideChatComposer(chat: SideChat, mainBusy: boolean) {
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = chat.busy || mainBusy;
  const dictation = useComposerDictation({ fieldRef: input, value: text, setValue: setText, disabled: busy });
  const latest = useRef({ chat, busy, finish: dictation.finish });
  latest.current = { chat, busy, finish: dictation.finish };

  useEffect(() => {
    setText('');
    if (chat.open) input.current?.focus();
  }, [chat.activeTabId, chat.open]);

  /** Returns false when nothing was sent (empty draft or a busy chat). */
  const submit = useCallback(async (): Promise<boolean> => {
    const question = (await latest.current.finish()).trim();
    if (!question || latest.current.busy) return false;
    setText('');
    void latest.current.chat.send(question).then((sent) => {
      if (!sent) setText((current) => current || question);
    });
    return true;
  }, []);

  return { text, setText, input, dictation, submit };
}
