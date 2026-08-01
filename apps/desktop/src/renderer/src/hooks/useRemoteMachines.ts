import { useCallback, useEffect, useState } from 'react';
import type { RemoteConnection, RemoteKind } from '@flexcrew/core/services/remote/connection.js';
import { useTerminalController } from '../contexts/TerminalContext.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

export interface RemoteForm {
  id?: string;
  kind: RemoteKind;
  name: string;
  host: string;
  user: string;
  port: string;
  identityFile: string;
  jumpHost: string;
}

export const EMPTY_REMOTE_FORM: RemoteForm = { kind: 'ssh', name: '', host: '', user: '', port: '', identityFile: '', jumpHost: '' };

export const formOf = (connection: RemoteConnection): RemoteForm => ({
  id: connection.id, kind: connection.kind, name: connection.name, host: connection.host, user: connection.user ?? '',
  port: connection.port ? String(connection.port) : '', identityFile: connection.identityFile ?? '', jumpHost: connection.jumpHost ?? '',
});

/**
 * The saved remote machines: list, add or edit, remove, test, and open a shell on one in the
 * terminal. Every action is the user's click; the host validates all input. A password is never
 * handled here: the shell asks for it in the terminal.
 */
export function useRemoteMachines(open: boolean, onClose: () => void, startChat: (id: string, folder: string) => Promise<void>) {
  const terminal = useTerminalController();
  const [machines, setMachines] = useState<RemoteConnection[]>([]);
  const [form, setForm] = useState<RemoteForm | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(null);
    void window.agentApi.listRemoteMachines().then(setMachines).catch(failure => setError(ipcErrorMessage(failure, 'The machines could not be loaded.')));
  }, [open]);

  const guard = useCallback(async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'That did not work.'));
    } finally {
      setBusy(null);
    }
  }, []);

  const save = useCallback(() => {
    if (!form) return;
    void guard('save', async () => {
      const { id, ...rest } = form;
      setMachines(await window.agentApi.saveRemoteMachine(id ? { id, ...rest } : rest));
      setForm(null);
    });
  }, [form, guard]);

  const remove = useCallback((id: string) => void guard(id, async () => { setMachines(await window.agentApi.deleteRemoteMachine(id)); }), [guard]);

  const test = useCallback((id: string) => void guard(id, async () => {
    setNotes(current => ({ ...current, [id]: 'Testing…' }));
    const result = await window.agentApi.testRemoteMachine(id);
    setNotes(current => ({ ...current, [id]: result.ok ? 'Connected.' : result.reason }));
  }), [guard]);

  /** Type the machine's shell line into the terminal (the user's click is the command). */
  /** Start a Code chat in `folder` on the machine; the host checks the folder there first. */
  const startRemoteChat = useCallback((id: string, folder: string) => void guard(id, async () => {
    await startChat(id, folder);
    onClose();
  }), [guard, startChat, onClose]);

  const openShell = useCallback((id: string) => void guard(id, async () => {
    if (!terminal?.run) throw new Error('Open a Code or Cowork chat to use its terminal.');
    const line = await window.agentApi.remoteShellLine(id);
    await terminal.run(line);
    onClose();
  }), [guard, terminal, onClose]);

  return { machines, form, setForm, busy, notes, error, save, remove, test, openShell, startRemoteChat, canOpenShell: !!terminal?.run };
}

export type RemoteMachinesController = ReturnType<typeof useRemoteMachines>;
