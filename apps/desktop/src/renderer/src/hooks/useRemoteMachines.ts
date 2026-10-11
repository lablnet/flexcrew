import { useCallback, useEffect, useState } from 'react';
import type { RemoteConnection, RemoteKind } from '@flexcrew/core/services/remote/connection.js';
import { useTerminalController } from '../contexts/TerminalContext.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { notifyRemoteMachinesChanged } from '../lib/remoteMachinesEvents.js';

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
 * terminal. Every action is the user's click; the host validates all input. A saved password goes
 * from the user's typing to the host and no further: it is not kept here after saving and the host
 * never sends one back (it only says which machines have one). The shell still asks in the terminal.
 */
export function useRemoteMachines(open: boolean, onClose: () => void, startChat: (id: string, folder: string) => Promise<void>, startServerChat: (id: string) => Promise<void>) {
  const terminal = useTerminalController();
  const [machines, setMachines] = useState<RemoteConnection[]>([]);
  const [form, setForm] = useState<RemoteForm | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [passwords, setPasswords] = useState<{ available: boolean; saved: string[] }>({ available: false, saved: [] });
  /** The machine whose password the user is typing, if any. */
  const [typing, setTyping] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTyping(null);
    void window.agentApi.remotePasswordState().then(setPasswords).catch(() => undefined);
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
      notifyRemoteMachinesChanged();
    });
  }, [form, guard]);

  const remove = useCallback((id: string) => void guard(id, async () => { setMachines(await window.agentApi.deleteRemoteMachine(id)); notifyRemoteMachinesChanged(); }), [guard]);

  const test = useCallback((id: string) => void guard(id, async () => {
    setNotes(current => ({ ...current, [id]: 'Testing…' }));
    const result = await window.agentApi.testRemoteMachine(id);
    setNotes(current => ({ ...current, [id]: result.ok ? 'Connected.' : result.reason }));
  }), [guard]);

  const savePassword = useCallback((id: string, password: string) => void guard(id, async () => {
    setPasswords(await window.agentApi.saveRemotePassword(id, password));
    setTyping(null);
    setNotes(current => ({ ...current, [id]: 'Password saved. Use Test to check it.' }));
  }), [guard]);

  const forgetPassword = useCallback((id: string) => void guard(id, async () => {
    setPasswords(await window.agentApi.forgetRemotePassword(id));
    setNotes(current => ({ ...current, [id]: 'Password forgotten.' }));
  }), [guard]);

  /** Type the machine's shell line into the terminal (the user's click is the command). */
  /** Start a Code chat in `folder` on the machine; the host checks the folder there first. */
  const startRemoteChat = useCallback((id: string, folder: string) => void guard(id, async () => {
    await startChat(id, folder);
    onClose();
  }), [guard, startChat, onClose]);

  /** Start a Server chat on the machine (the host reads its home folder there first). */
  const startServerChatOn = useCallback((id: string) => void guard(id, async () => {
    await startServerChat(id);
    onClose();
  }), [guard, startServerChat, onClose]);

  const openShell = useCallback((id: string) => void guard(id, async () => {
    if (!terminal?.run) throw new Error('Open a Code or Cowork chat to use its terminal.');
    const line = await window.agentApi.remoteShellLine(id);
    await terminal.run(line);
    onClose();
  }), [guard, terminal, onClose]);

  return { machines, form, setForm, busy, notes, error, save, remove, test, openShell, startRemoteChat, startServerChat: startServerChatOn, canOpenShell: !!terminal?.run, passwords, typing, setTyping, savePassword, forgetPassword };
}

export type RemoteMachinesController = ReturnType<typeof useRemoteMachines>;
