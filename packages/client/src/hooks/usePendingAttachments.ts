import { useCallback, useEffect, useRef, useState, type ClipboardEvent } from 'react';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';

export type PendingAttachment = MessageAttachment & {
  /** Local preview URL (blob) before persisted. */
  previewUrl?: string;
};

export interface AttachmentAdapter {
  sessionName: string;
  pickFiles: () => Promise<MessageAttachment[]>;
  pickDirectory?: () => Promise<MessageAttachment | null>;
  stageFromFiles: (files: File[]) => Promise<MessageAttachment[]>;
}

export function usePendingAttachments(adapter: AttachmentAdapter | null) {
  const [pending, setPending] = useState<PendingAttachment[]>([]);
  const pendingRef = useRef<PendingAttachment[]>(pending);
  pendingRef.current = pending;

  useEffect(() => {
    return () => {
      for (const item of pendingRef.current) {
        if (item.previewUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(item.previewUrl);
        }
      }
    };
  }, []);

  const addAttachments = useCallback((items: MessageAttachment[]) => {
    if (items.length === 0) return;
    setPending((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      const next = [...prev];
      for (const item of items) {
        if (seen.has(item.id)) continue;
        seen.add(item.id);
        next.push(item);
      }
      return next;
    });
  }, []);

  const removeAttachment = useCallback((id: string) => {
    const target = pendingRef.current.find((p) => p.id === id);
    if (target?.previewUrl?.startsWith('blob:')) {
      URL.revokeObjectURL(target.previewUrl);
    }
    setPending((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const clearAttachments = useCallback(() => {
    for (const p of pendingRef.current) {
      if (p.previewUrl?.startsWith('blob:')) URL.revokeObjectURL(p.previewUrl);
    }
    setPending([]);
  }, []);

  const addFromFiles = useCallback(async (files: File[]) => {
    if (!adapter || files.length === 0) return;
    const staged = await adapter.stageFromFiles(files);
    const withPreview: PendingAttachment[] = staged.map((att, i) => {
      const file = files[i];
      const previewUrl = file?.type.startsWith('image/')
        ? URL.createObjectURL(file)
        : undefined;
      return { ...att, previewUrl };
    });
    addAttachments(withPreview);
  }, [adapter, addAttachments]);

  const pickFiles = useCallback(async () => {
    if (!adapter) return;
    const picked = await adapter.pickFiles();
    addAttachments(picked);
  }, [adapter, addAttachments]);

  const pickDirectory = useCallback(async () => {
    if (!adapter?.pickDirectory) return;
    const dir = await adapter.pickDirectory();
    if (dir) addAttachments([dir]);
  }, [adapter, addAttachments]);

  const handlePaste = useCallback(async (event: ClipboardEvent) => {
    if (!adapter) return false;
    const items = event.clipboardData?.items;
    if (!items) return false;

    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item?.kind === 'file') {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }

    if (files.length === 0) return false;
    event.preventDefault();
    await addFromFiles(files);
    return true;
  }, [adapter, addFromFiles]);

  const stageForSend = useCallback((): MessageAttachment[] => {
    return pending.map(({ previewUrl: _preview, ...rest }) => rest);
  }, [pending]);

  return {
    pending,
    addAttachments,
    removeAttachment,
    clearAttachments,
    addFromFiles,
    pickFiles,
    pickDirectory,
    handlePaste,
    stageForSend,
    hasAttachments: pending.length > 0,
  };
}