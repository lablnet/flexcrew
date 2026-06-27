import {
  useCallback,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type SetStateAction,
} from 'react';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import { usePendingAttachments, type AttachmentAdapter } from './usePendingAttachments.js';

export interface UseChatInputOptions {
  attachmentAdapter: AttachmentAdapter | null;
  allowDirectory?: boolean;
  onSend: (text: string, attachments: MessageAttachment[]) => void;
  processing?: boolean;
  /**
   * Awaited before a message is sent, e.g. to stop dictation and let its final phrase land in
   * the draft. Text changes made through `setText` while it runs are included in the message.
   */
  beforeSubmit?: () => Promise<unknown> | void;
}

/**
 * Chat composer state: draft text, staged attachments and submit.
 *
 * `setText` updates a ref synchronously as well as React state, so `submit` always sends the
 * latest draft — including text inserted while `beforeSubmit` was awaited — and nothing from
 * a finished dictation can leak into the next draft.
 */
export function useChatInput({
  attachmentAdapter,
  allowDirectory = false,
  onSend,
  processing = false,
  beforeSubmit,
}: UseChatInputOptions) {
  const [text, setTextState] = useState('');
  const [showAddMenu, setShowAddMenu] = useState(false);
  const textRef = useRef('');
  const submittingRef = useRef(false);
  const latest = useRef({ processing, onSend, beforeSubmit });
  latest.current = { processing, onSend, beforeSubmit };

  const attachments = usePendingAttachments(attachmentAdapter);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;

  const setText = useCallback((value: SetStateAction<string>) => {
    const next = typeof value === 'function' ? value(textRef.current) : value;
    textRef.current = next;
    setTextState(next);
  }, []);

  const submit = useCallback(async () => {
    if (submittingRef.current || latest.current.processing) return;
    const hasContent = () => !!textRef.current.trim() || attachmentsRef.current.hasAttachments;
    if (!hasContent()) return;
    submittingRef.current = true;
    try {
      await latest.current.beforeSubmit?.();
      if (latest.current.processing) return;
      const trimmed = textRef.current.trim();
      const staged = attachmentsRef.current.stageForSend();
      if (!trimmed && staged.length === 0) return;
      latest.current.onSend(trimmed, staged);
      setText('');
      attachmentsRef.current.clearAttachments();
      setShowAddMenu(false);
    } finally {
      submittingRef.current = false;
    }
  }, [setText]);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLTextAreaElement>, extra?: (e: KeyboardEvent<HTMLTextAreaElement>) => void) => {
    extra?.(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submit();
    }
  }, [submit]);

  const onPaste = useCallback(async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    await attachments.handlePaste(e);
  }, [attachments]);

  const pickFiles = useCallback(async () => {
    await attachments.pickFiles();
  }, [attachments]);

  const pickDirectory = useCallback(async () => {
    if (allowDirectory) await attachments.pickDirectory();
  }, [allowDirectory, attachments]);

  return {
    text,
    setText,
    showAddMenu,
    setShowAddMenu,
    pendingAttachments: attachments.pending,
    removeAttachment: attachments.removeAttachment,
    hasAttachments: attachments.hasAttachments,
    pickFiles,
    pickDirectory,
    onPaste,
    onKeyDown,
    submit,
    canSubmit: (!!text.trim() || attachments.hasAttachments) && !processing,
  };
}
