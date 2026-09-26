import { useCallback, useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { usePendingAttachments } from '@flexcrew/client/hooks/usePendingAttachments.js';
import { useMessageQueueApi } from '@flexcrew/ui';
import { textForMainComposer } from '../lib/sideChat.js';
import type { useSideChat } from './useSideChat.js';
import { useComposerDictation } from './useComposerDictation.js';
import { useDesktopAttachments } from './useDesktopAttachments.js';

type SideChat = ReturnType<typeof useSideChat>;

/**
 * Side Chat composer: draft text, attached files, dictation, and submit. Files are staged for the conversation the
 * side chat branches from. Submitting waits for dictation's final phrase; a failed send restores the question and
 * the files so nothing typed, spoken or attached is lost. `sendToMain` hands the draft to the main chat instead:
 * it goes through the main chat's queue (waiting while that chat is busy), files included, since they were staged
 * for that chat.
 */
export function useSideChatComposer(chat: SideChat, mainBusy: boolean, sessionName: string) {
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = chat.busy || mainBusy;
  const dictation = useComposerDictation({ fieldRef: input, value: text, setValue: setText, disabled: busy });
  const adapter = useDesktopAttachments(sessionName);
  const attachments = usePendingAttachments(adapter);
  const [attachError, setAttachError] = useState<string | null>(null);
  const queue = useMessageQueueApi();
  const latest = useRef({ chat, busy, finish: dictation.finish, attachments });
  latest.current = { chat, busy, finish: dictation.finish, attachments };

  // A new tab or another conversation starts with an empty draft.
  useEffect(() => {
    setText('');
    setAttachError(null);
    latest.current.attachments.clearAttachments();
    if (chat.open) input.current?.focus();
  }, [chat.activeTabId, chat.open, sessionName]);

  const guarded = useCallback(async (work: () => Promise<unknown>) => {
    setAttachError(null);
    try {
      await work();
    } catch (failure) {
      setAttachError(failure instanceof Error ? failure.message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '') : 'The file could not be attached.');
    }
  }, []);

  const pickFiles = useCallback(() => void guarded(() => latest.current.attachments.pickFiles()), [guarded]);
  const onPaste = useCallback((event: ClipboardEvent) => {
    void guarded(() => latest.current.attachments.handlePaste(event));
  }, [guarded]);

  const hasAttachments = attachments.pending.length > 0;

  /** Returns false when nothing was sent (empty draft or a busy chat). */
  const submit = useCallback(async (): Promise<boolean> => {
    const question = (await latest.current.finish()).trim();
    const files = latest.current.attachments.stageForSend();
    if ((!question && files.length === 0) || latest.current.busy) return false;
    setText('');
    latest.current.attachments.clearAttachments();
    void latest.current.chat.send(question, files).then((sent) => {
      if (sent) return;
      // Nothing went out: the question and the files come back (unless the user already typed something new).
      setText((current) => current || question);
      latest.current.attachments.addAttachments(files);
    });
    return true;
  }, []);

  /** Returns false when nothing was handed over (an empty draft, or the main chat refused it). */
  const sendToMain = useCallback(async (): Promise<boolean> => {
    const task = textForMainComposer(await latest.current.finish()) ?? '';
    const files = latest.current.attachments.stageForSend();
    if (!task && files.length === 0) return false;
    if (!queue.submit(task, files)) return false;
    setText('');
    latest.current.attachments.clearAttachments();
    return true;
  }, [queue]);

  return {
    text, setText, input, dictation, submit, sendToMain,
    pending: attachments.pending, removeAttachment: attachments.removeAttachment, hasAttachments,
    pickFiles, onPaste, attachError,
  };
}
