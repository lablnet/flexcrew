import { useCallback, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import { usePendingAttachments, type AttachmentAdapter } from './usePendingAttachments.js';
import { useSpeechInput, type DictationAdapter } from './useSpeechInput.js';

export interface UseChatInputOptions {
  attachmentAdapter: AttachmentAdapter | null;
  dictationAdapter?: DictationAdapter | null;
  textareaRef?: RefObject<HTMLTextAreaElement | null>;
  allowDirectory?: boolean;
  onSend: (text: string, attachments: MessageAttachment[]) => void;
  processing?: boolean;
}

/**
 * Insert dictated text cleanly at the textarea's current caret position so the user
 * can type, backspace, and edit simultaneously while speaking.
 */
function insertAtCaret(
  current: string,
  chunk: string,
  el: HTMLTextAreaElement | null | undefined
): { next: string; caret: number } {
  const clean = chunk.trim();
  if (!clean) return { next: current, caret: current.length };

  const start = el && typeof el.selectionStart === 'number' ? el.selectionStart : current.length;
  const end = el && typeof el.selectionEnd === 'number' ? el.selectionEnd : start;
  const before = current.slice(0, start);
  const after = current.slice(end);
  const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
  const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
  const inserted = `${needsLeadingSpace ? ' ' : ''}${clean}${needsTrailingSpace ? ' ' : ''}`;
  const next = `${before}${inserted}${after}`;
  const caret = before.length + inserted.length;
  return { next, caret };
}

export function useChatInput({
  attachmentAdapter,
  dictationAdapter,
  textareaRef,
  allowDirectory = false,
  onSend,
  processing = false,
}: UseChatInputOptions) {
  const [text, setText] = useState('');
  const [showAddMenu, setShowAddMenu] = useState(false);

  const attachments = usePendingAttachments(attachmentAdapter);

  const handleTranscript = useCallback(
    (chunk: string, isFinal: boolean) => {
      if (!isFinal || !chunk.trim()) return;
      const el = textareaRef?.current;
      let nextCaret: number | null = null;
      setText((prev) => {
        const result = insertAtCaret(prev, chunk, el);
        nextCaret = result.caret;
        return result.next;
      });
      if (el && nextCaret !== null) {
        const pos = nextCaret;
        requestAnimationFrame(() => {
          if (document.activeElement === el) {
            el.setSelectionRange(pos, pos);
          }
          el.style.height = 'auto';
          el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
        });
      }
    },
    [textareaRef]
  );

  const {
    listening,
    transcribing,
    supported,
    interimText,
    level: voiceLevel,
    error: voiceError,
    clearError: clearVoiceError,
    start: startVoice,
    stop: stopVoice,
    toggle: toggleVoice,
  } = useSpeechInput({
    adapter: dictationAdapter,
    onTranscript: handleTranscript,
  });

  const submit = useCallback(() => {
    const trimmed = text.trim();
    const staged = attachments.stageForSend();
    if ((!trimmed && staged.length === 0) || processing) return;
    if (listening) stopVoice();
    onSend(trimmed, staged);
    setText('');
    attachments.clearAttachments();
    setShowAddMenu(false);
  }, [text, attachments, processing, listening, stopVoice, onSend]);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLTextAreaElement>, extra?: (e: KeyboardEvent<HTMLTextAreaElement>) => void) => {
    extra?.(e);
    if (e.defaultPrevented) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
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
    listening,
    transcribing,
    interimText,
    voiceLevel,
    voiceError,
    clearVoiceError,
    voiceSupported: supported,
    startVoice,
    stopVoice,
    toggleVoice,
    canSubmit: (!!text.trim() || attachments.hasAttachments) && !processing,
  };
}
