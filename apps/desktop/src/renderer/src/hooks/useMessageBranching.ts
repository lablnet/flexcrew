import { useCallback, useMemo } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { type MessageBranchingApi } from '@flexcrew/ui';

/** Connects the edit / switch-version actions to the main process. Errors come back as text, never as rejections. */
export function useMessageBranching(busy: boolean, sessionName?: string): MessageBranchingApi {
  const edit = useCallback(async (messageId: string, text: string): Promise<string | null> => {
    try {
      return (await window.agentApi.editMessage(messageId, text, sessionName)) ? null : 'Couldn’t start the edit. Wait for the current task to finish and try again.';
    } catch (error) {
      return ipcErrorMessage(error, 'Couldn’t edit that message.');
    }
  }, [sessionName]);

  const switchVersion = useCallback(async (forkId: string, index: number): Promise<string | null> => {
    try {
      return (await window.agentApi.switchMessageVersion(forkId, index, sessionName)) ? null : 'Couldn’t switch versions.';
    } catch (error) {
      return ipcErrorMessage(error, 'Couldn’t switch versions.');
    }
  }, [sessionName]);

  return useMemo(() => ({ busy, edit, switchVersion }), [busy, edit, switchVersion]);
}
