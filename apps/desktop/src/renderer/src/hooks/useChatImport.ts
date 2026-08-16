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

const cancelInHost = (token: string | null) => {
  if (token) void window.agentApi.cancelChatImport(token).catch(() => undefined);
};

/**
 * Settings → Chat history import flow: pick an export in the host file picker, show a preview,
 * then import on confirmation. The renderer only ever holds the preview and its opaque token.
 * The host also frees an unconfirmed export after a while, so a lost token cannot leak memory.
 */
export function useChatImport({ onImported, onOpenChat }: UseChatImportOptions) {
  const [phase, setPhase] = useState<ChatImportPhase>('idle');
  const [preview, setPreview] = useState<ChatImportPreview | null>(null);
  const [result, setResult] = useState<ChatImportResult | null>(null);
  const [error, setError] = useState('');
  const [refreshError, setRefreshError] = useState('');
  const pendingToken = useRef<string | null>(null);
  const mounted = useRef(true);

  // Leaving Settings mid-preview frees the parsed export in the host.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      cancelInHost(pendingToken.current);
    };
  }, []);

  const choose = useCallback(async () => {
    setError('');
    setRefreshError('');
    const before = phase;
    setPhase('reading');
    try {
      const next = await window.agentApi.pickChatImport();
      // Settings closed while the file was read: nobody will confirm it, so release it now.
      if (!mounted.current) return cancelInHost(next?.token ?? null);
      // Picker cancelled: keep whatever preview was already on screen.
      if (!next) return setPhase(before === 'preview' ? 'preview' : 'idle');
      pendingToken.current = next.token;
      setResult(null);
      setPreview(next);
      setPhase('preview');
    } catch (failure) {
      if (!mounted.current) return;
      pendingToken.current = null;
      setPreview(null);
      setPhase('idle');
      setError(ipcErrorMessage(failure, 'Could not read that file.'));
    }
  }, [phase]);

  const cancel = useCallback(() => {
    cancelInHost(pendingToken.current);
    pendingToken.current = null;
    setPreview(null);
    setPhase('idle');
  }, []);

  const confirm = useCallback(async () => {
    const token = pendingToken.current;
    if (!token || phase === 'importing') return;
    setError('');
    setPhase('importing');
    try {
      const outcome = await window.agentApi.confirmChatImport(token);
      setResult(outcome);
      setPhase('done');
    } catch (failure) {
      setPhase('idle');
      setError(ipcErrorMessage(failure, 'The import did not finish. Chats imported so far are kept; choose the file again to continue.'));
    } finally {
      // The host has dropped the export either way. Chats saved before a failure still belong in the list.
      pendingToken.current = null;
      setPreview(null);
      try {
        await onImported();
      } catch {
        if (mounted.current) setRefreshError('The chats were imported, but the chat list could not be refreshed. Reopen the sidebar to see them.');
      }
    }
  }, [phase, onImported]);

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
    error: error || refreshError,
    choose,
    cancel,
    confirm,
    openNewest,
  };
}
