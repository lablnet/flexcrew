import { useCallback, useEffect, useRef, useState, type ClipboardEvent } from 'react';
import { usePendingAttachments } from '@flexcrew/client/hooks/usePendingAttachments.js';
import { useDesktopQueue } from '../lib/desktopQueue.js';
import { HAND_OVER_REFUSED, handOverProblem, takeSideChatQuestion } from '../lib/sideChat.js';
import { useAppCommands } from './useAppCommands.js';
import type { useSideChat } from './useSideChat.js';
import { useComposerDictation } from './useComposerDictation.js';
import { useDesktopAttachments } from './useDesktopAttachments.js';

type SideChat = ReturnType<typeof useSideChat>;

/**
 * Side Chat composer: draft text, attached files, dictation, and submit. Files are staged for the conversation the
 * side chat branches from. Submitting waits for dictation's final phrase; a failed send restores the question and
 * the files so nothing typed, spoken or attached is lost. `sendToMain` hands the draft to the main chat instead,
 * through the main chat's queue (waiting while that chat is busy), files included since they were staged for that
 * chat. A draft it cannot send whole (too long, a command, files the main chat cannot take) stays, with the reason.
 */
export function useSideChatComposer(chat: SideChat, mainBusy: boolean, sessionName: string, mainTakesFiles = true) {
  const [text, setText] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const busy = chat.busy || mainBusy;
  const dictation = useComposerDictation({ fieldRef: input, value: text, setValue: setText, disabled: busy });
  const adapter = useDesktopAttachments(sessionName);
  const attachments = usePendingAttachments(adapter);
  const [attachError, setAttachError] = useState<string | null>(null);
  const queue = useDesktopQueue();
  const [handOverError, setHandOverError] = useState<string | null>(null);
  const [handingOver, setHandingOver] = useState(false);
  const handing = useRef(false);
  const latest = useRef({ chat, busy, finish: dictation.finish, attachments });
  latest.current = { chat, busy, finish: dictation.finish, attachments };

  // A new tab or another conversation starts with an empty draft, or with the question "Ask in side
  // chat" left for it (a quoted reply), which is placed in the box and never sent by itself.
  useEffect(() => {
    setText(chat.open ? takeSideChatQuestion() ?? '' : '');
    setAttachError(null);
    latest.current.attachments.clearAttachments();
    if (chat.open) input.current?.focus();
  }, [chat.activeTabId, chat.open, sessionName]);

  // "Ask in side chat" while Side Chat is already open: the effect above does not run again.
  useAppCommands(command => {
    if (command.type !== 'ask-in-side-chat' || !latest.current.chat.open) return;
    // The shell stores the question first; take it here so it is used once.
    queueMicrotask(() => {
      const question = takeSideChatQuestion();
      if (question) { setText(question); input.current?.focus(); }
    });
  });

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

  /** Hands the draft over once; a second click while it is on its way does nothing. */
  const handOver = useCallback(async (): Promise<void> => {
    if (handing.current) return;
    handing.current = true;
    setHandingOver(true);
    setHandOverError(null);
    try {
      const task = (await latest.current.finish()).trim();
      const files = latest.current.attachments.stageForSend();
      const problem = handOverProblem(task, files.length, mainTakesFiles);
      if (problem) { setHandOverError(problem); return; }
      if (!queue.submit(task, files)) { setHandOverError(HAND_OVER_REFUSED); return; }
      setText('');
      latest.current.attachments.clearAttachments();
    } finally {
      handing.current = false;
      setHandingOver(false);
    }
  }, [queue, mainTakesFiles]);
  const sendToMain = useCallback(() => { void handOver(); }, [handOver]);
  // A changed draft is a new attempt: the old reason no longer applies.
  useEffect(() => { setHandOverError(null); }, [text]);

  return {
    text, setText, input, dictation, submit, sendToMain, handOverError,
    canSendToMain: !handingOver && (text.trim().length > 0 || attachments.pending.length > 0),
    pending: attachments.pending, removeAttachment: attachments.removeAttachment, hasAttachments,
    pickFiles, onPaste, attachError,
  };
}
