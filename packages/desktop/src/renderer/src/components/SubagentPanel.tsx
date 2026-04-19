/**
 * Desktop panel showing active specialist (sub-)agents and their roles.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import type { SubagentEntry } from '@agentbuild/core/services/subagentRegistry.js';

interface SubagentPanelProps {
  subagents: SubagentEntry[];
}

function phaseColor(phase: SubagentEntry['phase']): string {
  switch (phase) {
    case 'running':
      return 'text-[#818cf8]';
    case 'done':
      return 'text-[#4ade80]';
    case 'error':
      return 'text-[#f87171]';
    default:
      return 'text-[#6b6b7b]';
  }
}

export function SubagentPanel({ subagents }: SubagentPanelProps) {
  const active = subagents.filter((s) => s.phase === 'running');
  if (active.length === 0) return null;

  return (
    <div className="border-b border-white/[0.06] bg-[#12121a]/80 px-6 py-2">
      <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-[#6b6b7b]">
        Specialists ({active.length})
      </p>
      <ul className="flex flex-col gap-1">
        {active.map((s) => (
          <li key={s.id} className="flex items-center gap-2 text-xs">
            <span className={`font-medium ${phaseColor(s.phase)}`}>{s.role}</span>
            <span className="truncate text-[#8b8b9a]">{s.task}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}