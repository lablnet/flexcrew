import { useState, type ReactNode } from 'react';
import { Activity, FolderOpen, KeyRound, Pencil, Plus, Server, Trash2, Wifi } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { ConfirmDialog, SegmentedControl } from '@flexcrew/ui';
import { isConnectionEnabled, type RemoteConnection, type RemoteKind } from '@flexcrew/core/services/remote/connection.js';
import { EMPTY_REMOTE_FORM, formOf, useRemoteMachines } from '../../hooks/useRemoteMachines.js';
import { REMOTE_NOTE_TONE_CLASS } from '../remote/remoteNoteTone.js';
import { useLogWatches } from '../../hooks/useLogWatches.js';
import { SettingsCard, SettingsPageHeader } from './SettingsCard.js';
import { SettingsSwitch } from './ModelList.js';

const fieldClass = 'w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none placeholder:text-subtle-dim focus:border-brand/50';
const labelClass = 'text-xs font-medium text-subtle-light';
/** Small status pill. Never wraps, so a narrow row moves it to the next line whole. */
const pillClass = 'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium';
/** Outline action that turns red on hover, for Delete and Remove. */
const dangerClass = 'hover:border-red-400/40 hover:text-red-300';
const KIND_OPTIONS: ReadonlyArray<readonly [RemoteKind, string]> = [['ssh', 'SSH'], ['wsl', 'WSL']];

/** Inline password entry for one SSH machine; never kept in renderer state after save. */
function MachinePasswordForm({ onSave, onCancel, busy }: { onSave: (password: string) => void; onCancel: () => void; busy: boolean }) {
  const [password, setPassword] = useState('');
  return (
    <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); if (password) onSave(password); }}>
      <input
        type="password"
        autoComplete="off"
        aria-label="SSH password"
        placeholder="Password (stored in your system keyring)"
        value={password}
        onChange={event => setPassword(event.target.value)}
        className={`${fieldClass} min-w-[12rem] flex-1`}
      />
      <Button type="submit" variant="primary" size="sm" disabled={busy || !password}>Save password</Button>
      <Button type="button" variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
    </form>
  );
}

/** One labelled field of the machine form. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1.5">
      <span className={labelClass}>{label}</span>
      {children}
    </label>
  );
}

/** Format the connection target line for display. */
function addressLabel(machine: RemoteConnection): string {
  if (machine.kind === 'wsl') return `WSL · ${machine.host}`;
  return `${machine.user ? `${machine.user}@` : ''}${machine.host}${machine.port ? `:${machine.port}` : ''}`;
}

/** Settings → Remote machines: view, add, edit, test, delete, enable/disable machines, and manage active log watches. */
export function RemoteMachinesSettings({ onClose }: { onClose?: () => void }) {
  const rm = useRemoteMachines(true);
  const logWatches = useLogWatches(true, onClose);
  const { form, setForm } = rm;
  const activeWatchCount = logWatches.watches.filter(({ watch }) => watch.enabled).length;

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={Server} title="Remote machines">
        Manage saved SSH hosts and WSL distributions. Turn a machine off to hide it from agents without deleting its configuration or saved keyring password.
      </SettingsPageHeader>

      {rm.error && <p role="alert" className="m-0 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-300">{rm.error}</p>}

      {form && (
        <div ref={rm.formRef} className="scroll-mt-6">
          <SettingsCard
            title={form.id ? 'Edit remote machine' : 'Add remote machine'}
            description="Passwords are never stored here. Use an SSH key or ssh-agent, or save a password in your system keyring after adding the machine."
          >
            <form className="space-y-4 p-5" onSubmit={event => { event.preventDefault(); rm.save(); }}>
              <SegmentedControl label="Connection type" value={form.kind} options={KIND_OPTIONS} onChange={kind => setForm({ ...form, kind })} className="w-fit" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name">
                  <input aria-label="Name" placeholder="Production web" value={form.name} maxLength={60} onChange={event => setForm({ ...form, name: event.target.value })} className={fieldClass} />
                </Field>
                <Field label={form.kind === 'ssh' ? 'Host' : 'Distribution'}>
                  <input
                    aria-label={form.kind === 'ssh' ? 'Host' : 'Distribution'}
                    placeholder={form.kind === 'ssh' ? '203.0.113.7 or ~/.ssh/config alias' : 'Ubuntu'}
                    value={form.host}
                    onChange={event => setForm({ ...form, host: event.target.value })}
                    className={fieldClass}
                  />
                </Field>
              </div>
              {form.kind === 'ssh' && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="User">
                      <input aria-label="User" placeholder="ubuntu (optional)" value={form.user} onChange={event => setForm({ ...form, user: event.target.value })} className={fieldClass} />
                    </Field>
                    <Field label="Port">
                      <input aria-label="Port" placeholder="22 (optional)" inputMode="numeric" value={form.port} onChange={event => setForm({ ...form, port: event.target.value })} className={fieldClass} />
                    </Field>
                  </div>
                  <Field label="Private key file">
                    <div className="flex items-stretch gap-2">
                      <input
                        aria-label="Private key file"
                        placeholder="/Users/you/.ssh/id_ed25519 (optional)"
                        value={form.identityFile}
                        onChange={event => setForm({ ...form, identityFile: event.target.value })}
                        className={`${fieldClass} min-w-0 flex-1`}
                      />
                      <Button type="button" variant="outline" size="sm" onClick={() => void rm.browseKeyFile()} className="h-auto shrink-0 whitespace-nowrap">
                        <FolderOpen className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Browse…
                      </Button>
                    </div>
                  </Field>
                  <Field label="Jump host">
                    <input aria-label="Jump host" placeholder="[user@]bastion[:port] (optional)" value={form.jumpHost} onChange={event => setForm({ ...form, jumpHost: event.target.value })} className={fieldClass} />
                  </Field>
                </>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
                {/* A label around the switch makes its text clickable too. */}
                <label className="flex cursor-pointer items-center gap-2.5">
                  <SettingsSwitch label="Available to agents" checked={form.enabled} onChange={enabled => setForm({ ...form, enabled })} />
                  <span className="text-xs text-subtle-light">Available to agents</span>
                </label>
                <div className="flex items-center gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setForm(null)}>Cancel</Button>
                  <Button type="submit" variant="primary" size="sm" disabled={rm.busy === 'save'}>
                    {rm.busy === 'save' ? 'Saving…' : 'Save machine'}
                  </Button>
                </div>
              </div>
            </form>
          </SettingsCard>
        </div>
      )}

      <SettingsCard
        icon={Server}
        title="Saved machines"
        description={rm.machines.length === 0 ? 'No remote machines saved yet.' : `${rm.machines.length} saved · ${rm.machines.filter(isConnectionEnabled).length} available to agents`}
        action={
          !form && (
            <Button variant="primary" size="sm" onClick={() => setForm({ ...EMPTY_REMOTE_FORM })} className="whitespace-nowrap">
              <Plus className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              Add machine
            </Button>
          )
        }
      >
        {rm.machines.length === 0 ? (
          <div className="p-5 text-sm text-subtle">
            Add an SSH server or WSL distribution here, or ask FlexCrew in any Code or Cowork chat to connect to a server.
          </div>
        ) : (
          <ul aria-label="Saved remote machines" className="m-0 list-none divide-y divide-white/[0.06] p-0">
            {rm.machines.map(machine => {
              const enabled = isConnectionEnabled(machine);
              const isBusy = rm.busy === machine.id;
              const hasPassword = rm.passwords.saved.includes(machine.id);
              const machineWatchCount = logWatches.watches.filter(({ watch }) => watch.machineId === machine.id && watch.enabled).length;
              const note = rm.notes[machine.id];
              return (
                <li key={machine.id} className="p-5">
                  {/* The details keep at least 14rem, so on a narrow window the actions move below them instead of squeezing them. */}
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                    <div className={`min-w-[14rem] flex-1 basis-[14rem] ${enabled ? '' : 'opacity-60'}`}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="m-0 min-w-0 truncate text-sm font-medium text-white" title={machine.name}>{machine.name}</p>
                        {!enabled && <span className={`${pillClass} bg-white/[0.06] text-subtle`}>Off for agents</span>}
                        {hasPassword && <span className={`${pillClass} bg-brand/15 text-brand-lighter`}>Keyring password</span>}
                        {machineWatchCount > 0 && (
                          <span className={`${pillClass} bg-indigo-500/15 text-indigo-300`}>
                            {machineWatchCount} {machineWatchCount === 1 ? 'log watch' : 'log watches'}
                          </span>
                        )}
                      </div>
                      <p className="m-0 mt-1 truncate font-mono text-xs text-subtle" title={addressLabel(machine)}>{addressLabel(machine)}</p>
                      {machine.identityFile && (
                        <p className="m-0 mt-0.5 truncate font-mono text-xs text-subtle-dim" title={machine.identityFile}>Key: {machine.identityFile}</p>
                      )}
                      {machine.jumpHost && (
                        <p className="m-0 mt-0.5 truncate font-mono text-xs text-subtle-dim" title={machine.jumpHost}>Jump: {machine.jumpHost}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SettingsSwitch
                        label={`Enable ${machine.name} for agents`}
                        title={enabled ? 'Available to agents. Turn off to hide it from them.' : 'Hidden from agents. Turn on to let them use it.'}
                        checked={enabled}
                        disabled={isBusy}
                        onChange={next => rm.toggleEnabled(machine, next)}
                      />
                      {/* Sets the switch apart from the buttons, which act on the machine rather than on agents. */}
                      <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/10" />
                      <Button variant="outline" size="sm" disabled={isBusy} onClick={() => rm.test(machine.id)}>
                        <Wifi className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Test
                      </Button>
                      {machine.kind === 'ssh' && rm.passwords.available && (
                        hasPassword ? (
                          <Button variant="outline" size="sm" disabled={isBusy} onClick={() => rm.forgetPassword(machine.id)}>
                            <KeyRound className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Forget password
                          </Button>
                        ) : (
                          <Button variant="outline" size="sm" disabled={isBusy} onClick={() => rm.setTyping(machine.id)}>
                            <KeyRound className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                            Set password…
                          </Button>
                        )
                      )}
                      <Button variant="outline" size="sm" disabled={isBusy} onClick={() => setForm(formOf(machine))}>
                        <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button variant="outline" size="sm" disabled={isBusy} aria-label={`Delete ${machine.name}`} onClick={() => rm.setDeleting(machine)} className={dangerClass}>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Delete
                      </Button>
                    </div>
                  </div>
                  {rm.typing === machine.id && (
                    <MachinePasswordForm
                      busy={isBusy}
                      onCancel={() => rm.setTyping(null)}
                      onSave={password => rm.savePassword(machine.id, password)}
                    />
                  )}
                  {note && <p role="status" className={`m-0 mt-2 break-words text-xs ${REMOTE_NOTE_TONE_CLASS[rm.noteTones[machine.id] ?? 'info']}`}>{note}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </SettingsCard>

      <SettingsCard
        icon={Activity}
        title="Log watches & alerts"
        description={
          logWatches.watches.length === 0 && logWatches.alerts.length === 0
            ? 'Runs automatically while FlexCrew is open without using AI models.'
            : `${activeWatchCount} active of ${logWatches.watches.length} ${logWatches.watches.length === 1 ? 'watch' : 'watches'} · ${logWatches.alerts.length} open ${logWatches.alerts.length === 1 ? 'alert' : 'alerts'}`
        }
      >
        {logWatches.error && (
          <div className="p-5">
            <p role="alert" className="m-0 text-xs text-amber-300">{logWatches.error}</p>
          </div>
        )}
        {logWatches.alerts.length > 0 && (
          <div className="space-y-2.5 border-b border-white/[0.06] p-5">
            <p className="m-0 text-xs font-semibold uppercase tracking-wide text-subtle">Recent alerts</p>
            <ul aria-label="Log watch alerts" className="m-0 flex list-none flex-col gap-2.5 p-0">
              {logWatches.alerts.map(({ alert, row }) => (
                <li key={alert.id} className="rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-4">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <div className="min-w-[12rem] flex-1">
                      <p className="m-0 truncate text-sm font-medium text-white" title={row.title}>{row.title}</p>
                      <p className="m-0 mt-0.5 text-xs text-subtle">{row.detail}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button variant="primary" size="sm" disabled={!row.canLookInto || logWatches.busy === alert.id} title={row.lookIntoTitle} onClick={() => logWatches.lookInto(alert)}>
                        Look into it
                      </Button>
                      <Button variant="outline" size="sm" disabled={logWatches.busy === alert.id} onClick={() => logWatches.dismiss(alert.id)}>
                        Dismiss
                      </Button>
                    </div>
                  </div>
                  {/* Log lines wrap at spaces first, so addresses and numbers are not cut in two. */}
                  <pre className="m-0 mt-3 max-h-32 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-code px-3 py-2.5 font-mono text-xs leading-relaxed text-white/80 [overflow-wrap:anywhere]">{row.lines}</pre>
                </li>
              ))}
            </ul>
          </div>
        )}
        {logWatches.watches.length === 0 ? (
          <div className="p-5 text-sm text-subtle">
            No log watches yet. In a Code or Cowork chat, ask for example &ldquo;tell me when nginx on my web server logs an error&rdquo;.
          </div>
        ) : (
          <ul aria-label="Active log watches" className="m-0 list-none divide-y divide-white/[0.06] p-0">
            {logWatches.watches.map(({ watch, row }) => {
              const isBusy = logWatches.busy === watch.id;
              return (
                <li key={watch.id} className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                    <div className={`min-w-[14rem] flex-1 basis-[14rem] ${watch.enabled ? '' : 'opacity-60'}`}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="m-0 min-w-0 truncate text-sm font-medium text-white" title={row.title}>{row.title}</p>
                        {!watch.enabled && <span className={`${pillClass} bg-white/[0.06] text-subtle`}>Paused</span>}
                      </div>
                      <p className="m-0 mt-1 truncate text-xs text-subtle" title={row.phrases}>{row.phrases}</p>
                      <p className={`m-0 mt-0.5 text-xs ${row.status.tone === 'warning' ? 'text-amber-300' : 'text-subtle-dim'}`}>{row.status.text}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <SettingsSwitch
                        label={`${row.toggleLabel} ${row.title}`}
                        title={watch.enabled ? 'Watching. Turn off to pause.' : 'Paused. Turn on to watch again.'}
                        checked={watch.enabled}
                        disabled={isBusy}
                        onChange={next => logWatches.setEnabled(watch.id, next)}
                      />
                      <span aria-hidden="true" className="mx-1 h-5 w-px bg-white/10" />
                      <Button variant="outline" size="sm" disabled={isBusy} aria-label={row.removeLabel} onClick={() => logWatches.remove(watch.id)} className={dangerClass}>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SettingsCard>

      <ConfirmDialog
        open={!!rm.deleting}
        title="Delete remote machine?"
        description={rm.deleting ? `Remove "${rm.deleting.name}" (${addressLabel(rm.deleting)}) and any saved keyring password for it?` : ''}
        confirmLabel="Delete machine"
        destructive
        onConfirm={rm.confirmRemove}
        onCancel={() => rm.setDeleting(null)}
      />
    </div>
  );
}
