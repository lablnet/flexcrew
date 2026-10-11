import { Server } from 'lucide-react';
import { useServerMachinePicker } from '../../hooks/useServerMachinePicker.js';
import { machineAddress } from '../../lib/remoteMachines.js';

const button = 'inline-flex h-7 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-white transition hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-40';

/** Shown in a Server chat that has no machine yet: choose one of the saved machines. Markup only. */
export function ServerMachinePicker({ startServerChat }: { startServerChat: (machineId: string) => Promise<void> }) {
  const picker = useServerMachinePicker(startServerChat);
  return (
    <section aria-label="Choose a machine" className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto bg-background px-4 py-12 text-white">
      <div className="w-full max-w-[520px]">
        <div className="mb-5 flex items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-300"><Server size={20} /></div>
          <div className="min-w-0">
            <h2 className="m-0 text-lg font-semibold">Which machine?</h2>
            <p className="m-0 mt-0.5 text-xs text-subtle">A Server chat works on one of your saved machines over SSH or WSL. It reads logs, services and config files there, and asks you before every change.</p>
          </div>
        </div>
        {picker.error && <p role="alert" className="m-0 mb-3 text-xs text-amber-300">{picker.error}</p>}
        {picker.machines === null ? (
          <p className="m-0 text-xs text-subtle">Loading machines…</p>
        ) : picker.machines.length === 0 ? (
          <p className="m-0 mb-3 text-xs text-subtle">No machines saved yet. Add one with its address and user. FlexCrew uses your SSH key, the SSH agent or a password you choose to save.</p>
        ) : (
          <ul aria-label="Saved machines" className="m-0 mb-3 flex list-none flex-col gap-2 p-0">
            {picker.machines.map(machine => (
              <li key={machine.id} className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] p-3">
                <div className="min-w-0 flex-1">
                  <p className="m-0 truncate text-sm font-medium" title={machine.name}>{machine.name}</p>
                  <p className="m-0 truncate font-mono text-2xs text-subtle">{machineAddress(machine)}</p>
                </div>
                <button type="button" onClick={() => void picker.start(machine.id)} disabled={picker.busy !== null} aria-label={`Start a Server chat on ${machine.name}`} className={`${button} !border-brand/40 !bg-brand/20`}>
                  {picker.busy === machine.id ? 'Connecting…' : 'Start chat'}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={picker.addMachine} className={button}>Add a machine…</button>
      </div>
    </section>
  );
}
