import { useState } from 'react';
import { FolderOpen, Server } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@lablnet/ui';
import { isConnectionEnabled } from '@flexcrew/core/services/remote/connection.js';
import { EMPTY_REMOTE_FORM, formOf, type RemoteMachinesController } from '../../hooks/useRemoteMachines.js';
import { REMOTE_NOTE_TONE_CLASS } from './remoteNoteTone.js';
import { SettingsSwitch } from '../settings/ModelList.js';

const button = 'inline-flex h-7 cursor-pointer items-center rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-white transition hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-40';
const field = 'w-full rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand/50';

/** Start a Code chat in a folder on one machine. */
function StartChat({ onStart, busy }: { onStart: (folder: string) => void; busy: boolean }) {
  const [folder, setFolder] = useState('');
  return (
    <form className="mt-2 flex gap-2" onSubmit={event => { event.preventDefault(); if (folder.trim()) onStart(folder); }}>
      <input aria-label="Folder on the machine" placeholder="/home/you/project" value={folder} onChange={event => setFolder(event.target.value)} className={field} />
      <button type="submit" disabled={busy || !folder.trim()} className={`${button} shrink-0 !border-brand/40 !bg-brand/20`}>{busy ? 'Checking…' : 'Start chat here'}</button>
    </form>
  );
}

/** The password the user chooses to save for one SSH machine. It leaves this field when saved and is never shown again. */
function PasswordField({ onSave, onCancel, busy }: { onSave: (password: string) => void; onCancel: () => void; busy: boolean }) {
  const [password, setPassword] = useState('');
  return (
    <form className="mt-2 flex gap-2" onSubmit={event => { event.preventDefault(); if (password) onSave(password); }}>
      <input type="password" autoComplete="off" aria-label="SSH password" placeholder="Password (kept in your system keyring)" value={password} onChange={event => setPassword(event.target.value)} className={field} />
      <button type="submit" disabled={busy || !password} className={`${button} shrink-0 !border-brand/40 !bg-brand/20`}>Save</button>
      <button type="button" onClick={onCancel} className={`${button} shrink-0`}>Cancel</button>
    </form>
  );
}

/** Saved SSH hosts and WSL distributions: add, test, and open a shell in the terminal. Markup only. */
export function RemoteMachinesDialog({ open, machines, onClose }: { open: boolean; machines: RemoteMachinesController; onClose: () => void }) {
  if (!open) return null;
  const { form, setForm } = machines;
  return (
    <Dialog open onOpenChange={next => !next && onClose()}>
      <DialogContent aria-label="Remote machines" className="!max-w-[min(94vw,640px)] w-[94vw] !p-0 overflow-hidden flex max-h-[80vh] flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl">
        <div className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.08] px-4 py-3">
          <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><Server size={16} /></div>
          <div className="min-w-0 flex-1">
            <DialogTitle className="m-0 text-sm font-semibold text-white">Remote machines</DialogTitle>
            <DialogDescription className="m-0 mt-0.5 text-[11px] text-subtle">SSH hosts and WSL distributions. Open shell types the connection into this chat&apos;s terminal, where a password is asked. A chat on a machine works in a folder there with a key, the SSH agent or a password you choose to save here (kept in your system keyring, never shown again).</DialogDescription>
          </div>
          {!form && <button type="button" onClick={() => setForm({ ...EMPTY_REMOTE_FORM })} className={button}>Add machine</button>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {machines.error && <p role="alert" className="m-0 mb-3 text-xs text-amber-300">{machines.error}</p>}
          {form ? (
            <form className="flex flex-col gap-2" onSubmit={event => { event.preventDefault(); machines.save(); }}>
              <div className="flex gap-2" role="group" aria-label="Kind">
                {(['ssh', 'wsl'] as const).map(kind => (
                  <button key={kind} type="button" aria-pressed={form.kind === kind} onClick={() => setForm({ ...form, kind })} className={`${button} ${form.kind === kind ? '!bg-white/[0.14]' : ''}`}>{kind === 'ssh' ? 'SSH' : 'WSL'}</button>
                ))}
              </div>
              <input aria-label="Name" placeholder="Name (shown in the list)" value={form.name} maxLength={60} onChange={event => setForm({ ...form, name: event.target.value })} className={field} />
              <input aria-label="Host" placeholder={form.kind === 'ssh' ? 'Host, address or name from ~/.ssh/config' : 'Distribution, for example Ubuntu'} value={form.host} onChange={event => setForm({ ...form, host: event.target.value })} className={field} />
              {form.kind === 'ssh' && (
                <>
                  <div className="flex gap-2">
                    <input aria-label="User" placeholder="User (optional)" value={form.user} onChange={event => setForm({ ...form, user: event.target.value })} className={field} />
                    <input aria-label="Port" placeholder="Port (optional)" value={form.port} inputMode="numeric" onChange={event => setForm({ ...form, port: event.target.value })} className={field} />
                  </div>
                  <div className="flex gap-2">
                    <input aria-label="Key file" placeholder="Key file, full path (optional; the SSH agent is used otherwise)" value={form.identityFile} onChange={event => setForm({ ...form, identityFile: event.target.value })} className={`${field} min-w-0 flex-1`} />
                    <button type="button" onClick={() => void machines.browseKeyFile()} className={`${button} shrink-0 whitespace-nowrap`}><FolderOpen size={12} className="mr-1" aria-hidden="true" />Browse…</button>
                  </div>
                  <input aria-label="Jump host" placeholder="Jump host, [user@]host[:port] (optional)" value={form.jumpHost} onChange={event => setForm({ ...form, jumpHost: event.target.value })} className={field} />
                </>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setForm(null)} className={button}>Cancel</button>
                <button type="submit" disabled={machines.busy === 'save'} className={`${button} !border-brand/40 !bg-brand/20`}>Save</button>
              </div>
            </form>
          ) : machines.machines.length === 0 ? (
            <p className="m-0 text-xs text-subtle">No machines yet. Add one to open a shell on it from the terminal.</p>
          ) : (
            <ul aria-label="Machines" className="m-0 flex list-none flex-col gap-2 p-0">
              {machines.machines.map(machine => (
                <li key={machine.id} className="rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className={`min-w-0 flex-1 ${isConnectionEnabled(machine) ? '' : 'opacity-60'}`}>
                      <p className="m-0 truncate text-sm font-medium text-white">{machine.name}</p>
                      <p className="m-0 truncate font-mono text-2xs text-subtle">{machine.kind === 'wsl' ? `WSL · ${machine.host}` : `${machine.user ? `${machine.user}@` : ''}${machine.host}${machine.port ? `:${machine.port}` : ''}`}</p>
                    </div>
                    <SettingsSwitch
                      label={`Enable ${machine.name} for agents`}
                      checked={isConnectionEnabled(machine)}
                      disabled={machines.busy === machine.id}
                      onChange={next => machines.toggleEnabled(machine, next)}
                    />
                    <button type="button" onClick={() => machines.openShell(machine.id)} disabled={!machines.canOpenShell || machines.busy === machine.id} title={machines.canOpenShell ? 'Open a shell on this machine in the terminal' : 'Open a Code or Cowork chat first'} className={`${button} !border-brand/40 !bg-brand/20`}>Open shell</button>
                    {machine.kind === 'ssh' && machines.passwords.available && (machines.passwords.saved.includes(machine.id)
                      ? <button type="button" onClick={() => machines.forgetPassword(machine.id)} disabled={machines.busy === machine.id} title="Remove the saved password from your system keyring" className={button}>Forget password</button>
                      : <button type="button" onClick={() => machines.setTyping(machine.id)} disabled={machines.busy === machine.id} title="Save a password for this machine in your system keyring, for chats that cannot use a key or the SSH agent" className={button}>Save password…</button>)}
                    <button type="button" onClick={() => machines.test(machine.id)} disabled={machines.busy === machine.id} title="Run one harmless command to see whether FlexCrew can reach it without a password" className={button}>Test</button>
                    <button type="button" onClick={() => setForm(formOf(machine))} className={button}>Edit</button>
                    <button type="button" onClick={() => machines.remove(machine.id)} disabled={machines.busy === machine.id} aria-label={`Remove ${machine.name}`} className={button}>Remove</button>
                  </div>
                  {machines.typing === machine.id && <PasswordField busy={machines.busy === machine.id} onCancel={() => machines.setTyping(null)} onSave={password => machines.savePassword(machine.id, password)} />}
                  <StartChat busy={machines.busy === machine.id} onStart={folder => machines.startRemoteChat(machine.id, folder)} />
                  {machines.notes[machine.id] && <p role="status" className={`m-0 mt-1.5 break-words text-2xs ${REMOTE_NOTE_TONE_CLASS[machines.noteTones[machine.id] ?? 'info']}`}>{machines.notes[machine.id]}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
