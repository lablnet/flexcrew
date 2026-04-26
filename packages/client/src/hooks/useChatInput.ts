import { useCallback, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import type { MessageAttachment } from '@agentbuild/core/types/attachment.js';
import { usePendingAttachments, type AttachmentAdapter } from './usePendingAttachments.js';
import { useSpeechInput } from './useSpeechInput.js';

export interface UseChatInputOptions {
  attachmentAdapter: AttachmentAdapter | null;
  allowDirectory?: boolean;
  onSend: (text: string, attachments: MessageAttachment[]) => void;
  processing?: boolean;
}

export function useChatInput({
  attachmentAdapter,
  allowDirectory = false,
  onSend,
  processing = false,
}: UseChatInputOptions) {
  const [text, setText] = useState('');
  const [showAddMenu, setShowAddMenu] = useState(false);

  const attachments = usePendingAttachments(attachmentAdapter);

  const { listening, supported, toggle: toggleVoice } = useSpeechInput({
    onTranscript: (chunk, isFinal) => {
      if (!isFinal) return;
      setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${chunk}` : chunk));
    },
  });

  const submit = useCallback(() => {
    const trimmed = text.trim();
    const staged = attachments.stageForSend();
    if ((!trimmed && staged.length === 0) || processing) return;
    onSend(trimmed, staged);
    setText('');
    attachments.clearAttachments();
    setShowAddMenu(false);
  }, [text, attachments, processing, onSend]);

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
    voiceSupported: supported,
    toggleVoice,
    canSubmit: (!!text.trim() || attachments.hasAttachments) && !processing,
  };
}