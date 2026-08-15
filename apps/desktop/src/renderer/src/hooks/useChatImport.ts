import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatImportPreview, ChatImportResult } from '@flexcrew/core/types/chatImport.js';
import { chatsToImport, previewSummary, resultMessage } from '../lib/chatImportView.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

export type ChatImportPhase = 'idle' | 'reading' | 'preview' | 'importing' | 'done';

interface UseChatImportOptions {
  /** Reload the chat list after an import so the new chats appear in the sidebar. */
  onImported: () => Promise<void> | void;
  /** Open a chat (leaves Settings). */
  onOpenChat: (name: string) => void;
}

/**
 * Settings → Chat history import flow: pick an export in the host file picker, show a preview,
 * then import on confirmation. The renderer only ever holds the preview and its opaque token.
 */
export function useChatImport({ onImported, onOpenChat }: UseChatImportOptions) {
  const [phase, setPhase] = useState<ChatImportPhase>('idle');
  const [preview, setPreview] = useState<ChatImportPreview | null>(null);
  const [result, setResult] = useState<ChatImportResult | null>(null);
  const [error, setError] = useState('');
  // The token survives unmount so leaving Settings mid-preview frees the parsed export in the host.
  const pendingToken = useRef<string | null>(null);

  useEffect(() => () => {
    if (pendingToken.current) void window.agentApi.cancelChatImport(pendingToken.current).catch(() => undefined);
  }, []);

  const choose = useCallback(async () => {
    setError('');
    setResult(null);
    setPhase('reading');
    try {
      const next = await window.agentApi.pickChatImport();
      pendingToken.current = next?.token ?? null;
      setPreview(next);
      setPhase(next ? 'preview' : 'idle');
    } catch (failure) {
      setPreview(null);
      setPhase('idle');
      setError(ipcErrorMessage(failure, 'Could not read that file.'));
    }
  }, []);

  const cancel = useCallback(() => {
    if (pendingToken.current) void window.agentApi.cancelChatImport(pendingToken.current).catch(() => undefined);
    pendingToken.current = null;
    setPreview(null);
    setPhase('idle');
  }, []);

  const confirm = useCallback(async () => {
    const token = pendingToken.current;
    if (!token) return;
    setError('');
    setPhase('importing');
    try {
      const outcome = await window.agentApi.confirmChatImport(token);
      pendingToken.current = null;
      setResult(outcome);
      setPreview(null);
      setPhase('done');
      await onImported();
    } catch (failure) {
      // The host has already dropped the pending export; the user picks the file again.
      pendingToken.current = null;
      setPreview(null);
      setPhase('idle');
      setError(ipcErrorMessage(failure, 'The import did not finish. Chats imported so far are kept; choose the file again to continue.'));
    }
  }, [onImported]);

  const openNewest = useCallback(() => {
    if (result?.newestSession) onOpenChat(result.newestSession);
  }, [result, onOpenChat]);

  return {
    phase,
    busy: phase === 'reading' || phase === 'importing',
    preview,
    summary: preview ? previewSummary(preview) : [],
    canImport: !!preview && chatsToImport(preview) > 0,
    resultText: result ? resultMessage(result) : '',
    canOpenNewest: !!result?.newestSession,
    /** The how-to-export steps are shown until a file is chosen or an import finished. */
    showSteps: phase === 'idle' && !result,
    error,
    choose,
    cancel,
    confirm,
    openNewest,
  };
}
