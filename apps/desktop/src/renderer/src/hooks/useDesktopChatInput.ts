import { useRef, type RefObject } from 'react';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import { useChatInput } from '@flexcrew/client/hooks/useChatInput.js';
import { useComposerDictation } from './useComposerDictation.js';
import { useDesktopAttachments } from './useDesktopAttachments.js';

/** Max auto-grown height of the main composer, matching its `max-h-40` class. */
const COMPOSER_MAX_HEIGHT_PX = 160;

interface DesktopChatInputOptions {
  sessionName: string;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  allowDirectory: boolean;
  /** Agent or side chat is working: sending and starting dictation are blocked. */
  busy: boolean;
  onSend: (text: string, attachments: MessageAttachment[]) => void;
}

/**
 * Main chat composer: draft/attachments (`useChatInput`) plus dictation. Sending first stops
 * dictation and waits for its final phrase, so that phrase is sent and never leaks into the
 * next draft.
 */
export function useDesktopChatInput({ sessionName, textareaRef, allowDirectory, busy, onSend }: DesktopChatInputOptions) {
  const attachmentAdapter = useDesktopAttachments(sessionName, { allowDirectory });
  const finishDictationRef = useRef<() => Promise<unknown>>(async () => {});

  const input = useChatInput({
    attachmentAdapter,
    allowDirectory,
    onSend,
    processing: busy,
    beforeSubmit: () => finishDictationRef.current(),
  });

  const dictation = useComposerDictation({
    fieldRef: textareaRef,
    value: input.text,
    setValue: input.setText,
    disabled: busy,
    autoResizeMaxPx: COMPOSER_MAX_HEIGHT_PX,
  });
  finishDictationRef.current = dictation.finish;

  return { ...input, dictation };
}
