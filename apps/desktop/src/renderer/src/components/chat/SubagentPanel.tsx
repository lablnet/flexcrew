/**
 * Desktop panel showing active specialist (sub-)agents and their roles.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import type { SubagentEntry } from '@flexcrew/core/types/subagent.js';

interface SubagentPanelProps {
  subagents: SubagentEntry[];
}

function phaseColor(phase: SubagentEntry['phase']): string {
  switch (phase) {
    case 'running':
      return 'text-brand-light';
    case 'done':
      return 'text-green-400';
    case 'error':
      return 'text-red-400';
    default:
      return 'text-subtle-dim';
  }
}

export function SubagentPanel({ subagents }: SubagentPanelProps) {
  const active = subagents.filter((s) => s.phase === 'running');
  if (active.length === 0) return null;

  return (
    <div className="border-b border-white/[0.06] bg-surface-elevated/80 px-6 py-2">
      <p className="mb-1.5 text-2xs font-medium uppercase tracking-wider text-subtle-dim">
        Specialists ({active.length})
      </p>
      <ul className="flex flex-col gap-1">
        {active.map((s) => (
          <li key={s.id} className="flex items-center gap-2 text-xs">
            <span className={`font-medium ${phaseColor(s.phase)}`}>{s.role}</span>
            <span className="truncate text-subtle">{s.task}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}