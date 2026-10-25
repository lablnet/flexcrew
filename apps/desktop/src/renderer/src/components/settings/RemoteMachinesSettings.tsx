import { useState } from 'react';
import { Activity, FolderOpen, KeyRound, Pencil, Plus, Server, Trash2, Wifi } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { ConfirmDialog } from '@flexcrew/ui';
import { isConnectionEnabled, type RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import { EMPTY_REMOTE_FORM, formOf, useRemoteMachines } from '../../hooks/useRemoteMachines.js';
import { useLogWatches } from '../../hooks/useLogWatches.js';
import { SettingsCard, SettingsPageHeader } from './SettingsCard.js';
import { SettingsSwitch } from './ModelList.js';

const fieldClass = 'w-full rounded-lg border border-white/10 bg-surface-input px-3 py-2 text-sm text-white outline-none placeholder:text-subtle-dim focus:border-brand/50';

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
        className={`${fieldClass} min-w-0 flex-1`}
      />
      <Button type="submit" variant="primary" size="sm" disabled={busy || !password}>Save password</Button>
      <Button type="button" variant="outline" size="sm" onClick={onCancel}>Cancel</Button>
    </form>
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
        <SettingsCard
          title={form.id ? 'Edit remote machine' : 'Add remote machine'}
          description="Passwords are never stored here — use SSH keys, ssh-agent, or save a password in your system keyring after adding the machine."
        >
          <form className="space-y-3 p-5" onSubmit={event => { event.preventDefault(); rm.save(); }}>
            <div className="flex items-center gap-2" role="group" aria-label="Connection type">
              {(['ssh', 'wsl'] as const).map(kind => (
                <Button
                  key={kind}
                  type="button"
                  size="sm"
                  variant={form.kind === kind ? 'primary' : 'outline'}
                  aria-pressed={form.kind === kind}
                  onClick={() => setForm({ ...form, kind })}
                >
                  {kind === 'ssh' ? 'SSH' : 'WSL'}
                </Button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-subtle-light">Name</span>
                <input
                  aria-label="Name"
                  placeholder="Production web"
                  value={form.name}
                  maxLength={60}
                  onChange={event => setForm({ ...form, name: event.target.value })}
                  className={fieldClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-subtle-light">{form.kind === 'ssh' ? 'Host' : 'Distribution'}</span>
                <input
                  aria-label={form.kind === 'ssh' ? 'Host' : 'Distribution'}
                  placeholder={form.kind === 'ssh' ? '203.0.113.7 or ~/.ssh/config alias' : 'Ubuntu'}
                  value={form.host}
                  onChange={event => setForm({ ...form, host: event.target.value })}
                  className={fieldClass}
                />
              </label>
            </div>
            {form.kind === 'ssh' && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-subtle-light">User</span>
                    <input
                      aria-label="User"
                      placeholder="ubuntu (optional)"
                      value={form.user}
                      onChange={event => setForm({ ...form, user: event.target.value })}
                      className={fieldClass}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-subtle-light">Port</span>
                    <input
                      aria-label="Port"
                      placeholder="22 (optional)"
                      inputMode="numeric"
                      value={form.port}
                      onChange={event => setForm({ ...form, port: event.target.value })}
                      className={fieldClass}
                    />
                  </label>
                </div>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-subtle-light">Private key file</span>
                  <div className="flex items-center gap-2">
                    <input
                      aria-label="Private key file"
                      placeholder="/Users/you/.ssh/id_ed25519 (optional)"
                      value={form.identityFile}
                      onChange={event => setForm({ ...form, identityFile: event.target.value })}
                      className={`${fieldClass} min-w-0 flex-1`}
                    />
                    <Button type="button" variant="outline" size="sm" onClick={() => void rm.browseKeyFile()} className="shrink-0 whitespace-nowrap">
                      <FolderOpen className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      Browse…
                    </Button>
                  </div>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-subtle-light">Jump host</span>
                  <input
                    aria-label="Jump host"
                    placeholder="[user@]bastion[:port] (optional)"
                    value={form.jumpHost}
                    onChange={event => setForm({ ...form, jumpHost: event.target.value })}
                    className={fieldClass}
                  />
                </label>
              </>
            )}
            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2.5">
                <SettingsSwitch
                  label="Available to agents"
                  checked={form.enabled}
                  onChange={enabled => setForm({ ...form, enabled })}
                />
                <span className="text-xs text-subtle-light">Available to agents</span>
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setForm(null)}>Cancel</Button>
                <Button type="submit" variant="primary" size="sm" disabled={rm.busy === 'save'}>
                  {rm.busy === 'save' ? 'Saving…' : 'Save machine'}
                </Button>
              </div>
            </div>
          </form>
        </SettingsCard>
      )}

      <SettingsCard
        icon={Server}
        title="Saved machines"
        description={rm.machines.length === 0 ? 'No remote machines saved yet.' : `${rm.machines.length} saved · ${rm.machines.filter(isConnectionEnabled).length} available to agents`}
        action={
          !form && (
            <Button variant="primary" size="sm" onClick={() => setForm({ ...EMPTY_REMOTE_FORM })}>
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
              return (
                <li key={machine.id} className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className={`min-w-0 flex-1 ${enabled ? '' : 'opacity-60'}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="m-0 truncate text-sm font-medium text-white" title={machine.name}>{machine.name}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${enabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.06] text-subtle'}`}>
                          {enabled ? 'Enabled for agents' : 'Off for agents'}
                        </span>
                        {hasPassword && (
                          <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[11px] font-medium text-brand-lighter">Keyring password</span>
                        )}
                        {machineWatchCount > 0 && (
                          <span className="rounded-full bg-indigo-500/15 px-2 py-0.5 text-[11px] font-medium text-indigo-300">
                            {machineWatchCount} {machineWatchCount === 1 ? 'log watch' : 'log watches'}
                          </span>
                        )}
                      </div>
                      <p className="m-0 mt-1 truncate font-mono text-xs text-subtle" title={addressLabel(machine)}>{addressLabel(machine)}</p>
                      {machine.identityFile && (
                        <p className="m-0 mt-0.5 truncate font-mono text-[11px] text-subtle-dim" title={machine.identityFile}>Key: {machine.identityFile}</p>
                      )}
                      {machine.jumpHost && (
                        <p className="m-0 mt-0.5 truncate font-mono text-[11px] text-subtle-dim" title={machine.jumpHost}>Jump: {machine.jumpHost}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SettingsSwitch
                        label={`Enable ${machine.name} for agents`}
                        checked={enabled}
                        disabled={isBusy}
                        onChange={next => rm.toggleEnabled(machine, next)}
                      />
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
                            Password…
                          </Button>
                        )
                      )}
                      <Button variant="outline" size="sm" disabled={isBusy} onClick={() => setForm(formOf(machine))}>
                        <Pencil className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </Button>
                      <Button variant="outline" size="sm" disabled={isBusy} aria-label={`Delete ${machine.name}`} onClick={() => rm.setDeleting(machine)}>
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
                  {rm.notes[machine.id] && <p className="m-0 mt-2 text-xs text-subtle">{rm.notes[machine.id]}</p>}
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
          <div className="space-y-2 p-5">
            <p className="m-0 text-xs font-semibold uppercase tracking-wide text-subtle">Recent alerts</p>
            <ul aria-label="Log watch alerts" className="m-0 flex list-none flex-col gap-2 p-0">
              {logWatches.alerts.map(({ alert, row }) => (
                <li key={alert.id} className="rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-sm font-medium text-white" title={row.title}>{row.title}</p>
                      <p className="m-0 text-xs text-subtle">{row.detail}</p>
                    </div>
                    <Button variant="primary" size="sm" disabled={!row.canLookInto || logWatches.busy === alert.id} title={row.lookIntoTitle} onClick={() => logWatches.lookInto(alert)}>
                      Look into it
                    </Button>
                    <Button variant="outline" size="sm" disabled={logWatches.busy === alert.id} onClick={() => logWatches.dismiss(alert.id)}>
                      Dismiss
                    </Button>
                  </div>
                  <pre className="m-0 mt-2 max-h-32 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-surface-code p-2.5 font-mono text-xs text-white/80">{row.lines}</pre>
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
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className={`min-w-0 flex-1 ${watch.enabled ? '' : 'opacity-60'}`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="m-0 truncate text-sm font-medium text-white" title={row.title}>{row.title}</p>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${watch.enabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-white/[0.06] text-subtle'}`}>
                          {watch.enabled ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      <p className="m-0 mt-1 truncate text-xs text-subtle" title={row.phrases}>{row.phrases}</p>
                      <p className={`m-0 mt-0.5 text-xs ${row.status.tone === 'warning' ? 'text-amber-300' : 'text-subtle-dim'}`}>{row.status.text}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SettingsSwitch
                        label={`${row.toggleLabel} ${row.title}`}
                        checked={watch.enabled}
                        disabled={isBusy}
                        onChange={next => logWatches.setEnabled(watch.id, next)}
                      />
                      <Button variant="outline" size="sm" disabled={isBusy} aria-label={row.removeLabel} onClick={() => logWatches.remove(watch.id)}>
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
