import { useCallback, useEffect, useRef, useState } from 'react';
import { isConnectionEnabled, type RemoteConnection, type RemoteKind } from '@flexcrew/core/services/remote/connection.js';
import { useTerminalController } from '../contexts/TerminalContext.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { smoothScroll } from '../lib/accessibility/accessibilityController.js';

export interface RemoteForm {
  id?: string;
  kind: RemoteKind;
  name: string;
  host: string;
  user: string;
  port: string;
  identityFile: string;
  jumpHost: string;
  enabled: boolean;
}

/** How the note under a machine reads: a plain update, a success, or a problem. */
export type RemoteNoteTone = 'info' | 'ok' | 'warning';

export const EMPTY_REMOTE_FORM: RemoteForm = {
  kind: 'ssh', name: '', host: '', user: '', port: '', identityFile: '', jumpHost: '', enabled: true,
};

export const formOf = (connection: RemoteConnection): RemoteForm => ({
  id: connection.id, kind: connection.kind, name: connection.name, host: connection.host, user: connection.user ?? '',
  port: connection.port ? String(connection.port) : '', identityFile: connection.identityFile ?? '',
  jumpHost: connection.jumpHost ?? '', enabled: isConnectionEnabled(connection),
});

/**
 * The saved remote machines: list, add or edit, enable/disable for agents, remove, test, and open
 * a shell on one in the terminal. Shared by the command-palette dialog and Settings → Remote machines.
 * A saved password goes from the user's typing to the host and no further: it is not kept here
 * after saving and the host never sends one back (it only says which machines have one).
 */
export function useRemoteMachines(
  open: boolean,
  onClose?: () => void,
  startChat?: (id: string, folder: string) => Promise<void>,
) {
  const terminal = useTerminalController();
  const [machines, setMachines] = useState<RemoteConnection[]>([]);
  const [form, setForm] = useState<RemoteForm | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [noteTones, setNoteTones] = useState<Record<string, RemoteNoteTone>>({});
  /** The add or edit form; brought into view when it opens, since Edit is pressed further down the page. */
  const formRef = useRef<HTMLDivElement>(null);
  const formKey = form ? (form.id ?? 'new') : null;
  const [error, setError] = useState<string | null>(null);
  const [passwords, setPasswords] = useState<{ available: boolean; saved: string[] }>({ available: false, saved: [] });
  /** The machine whose password the user is typing, if any. */
  const [typing, setTyping] = useState<string | null>(null);
  /** Machine pending delete confirmation in Settings. */
  const [deleting, setDeleting] = useState<RemoteConnection | null>(null);

  const reload = useCallback(() => {
    setError(null);
    void window.agentApi.remotePasswordState().then(setPasswords).catch(() => undefined);
    void window.agentApi.listRemoteMachines().then(setMachines).catch(failure => setError(ipcErrorMessage(failure, 'The machines could not be loaded.')));
  }, []);

  useEffect(() => {
    if (!open) return;
    setTyping(null);
    setDeleting(null);
    setForm(null);
    reload();
  }, [open, reload]);

  useEffect(() => {
    if (!formKey) return;
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: smoothScroll(), block: 'nearest' }));
  }, [formKey]);

  const note = useCallback((id: string, text: string, tone: RemoteNoteTone = 'info') => {
    setNotes(current => ({ ...current, [id]: text }));
    setNoteTones(current => ({ ...current, [id]: tone }));
  }, []);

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

  const toggleEnabled = useCallback((machine: RemoteConnection, enabled: boolean) => void guard(machine.id, async () => {
    setMachines(await window.agentApi.saveRemoteMachine({ ...machine, enabled }));
  }), [guard]);

  const browseKeyFile = useCallback(async () => {
    const picked = await window.agentApi.pickQAFile('Select SSH private key file');
    if (picked) setForm(current => (current ? { ...current, identityFile: picked } : current));
  }, []);

  const remove = useCallback((id: string) => void guard(id, async () => {
    setMachines(await window.agentApi.deleteRemoteMachine(id));
    setDeleting(current => (current?.id === id ? null : current));
  }), [guard]);

  const confirmRemove = useCallback(() => {
    if (deleting) remove(deleting.id);
  }, [deleting, remove]);

  const test = useCallback((id: string) => void guard(id, async () => {
    note(id, 'Testing…');
    const result = await window.agentApi.testRemoteMachine(id);
    if (result.ok) note(id, 'Connected.', 'ok');
    else note(id, result.reason, 'warning');
  }), [guard, note]);

  const savePassword = useCallback((id: string, password: string) => void guard(id, async () => {
    setPasswords(await window.agentApi.saveRemotePassword(id, password));
    setTyping(null);
    note(id, 'Password saved. Use Test to check it.', 'ok');
  }), [guard, note]);

  const forgetPassword = useCallback((id: string) => void guard(id, async () => {
    setPasswords(await window.agentApi.forgetRemotePassword(id));
    note(id, 'Password forgotten.');
  }), [guard, note]);

  /** Start a Code chat in `folder` on the machine; the host checks the folder there first. */
  const startRemoteChat = useCallback((id: string, folder: string) => {
    if (!startChat) return;
    void guard(id, async () => {
      await startChat(id, folder);
      onClose?.();
    });
  }, [guard, startChat, onClose]);

  const openShell = useCallback((id: string) => void guard(id, async () => {
    if (!terminal?.run) throw new Error('Open a Code or Cowork chat to use its terminal.');
    const line = await window.agentApi.remoteShellLine(id);
    await terminal.run(line);
    onClose?.();
  }), [guard, terminal, onClose]);

  return {
    machines, form, setForm, formRef, busy, notes, noteTones, error, reload,
    save, remove, deleting, setDeleting, confirmRemove,
    toggleEnabled, browseKeyFile, test, openShell, startRemoteChat,
    canOpenShell: !!terminal?.run, passwords, typing, setTyping, savePassword, forgetPassword,
  };
}

export type RemoteMachinesController = ReturnType<typeof useRemoteMachines>;
