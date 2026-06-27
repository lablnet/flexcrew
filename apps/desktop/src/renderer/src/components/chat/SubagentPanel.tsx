/**
 * Desktop panel showing active specialist (sub-)agents, their current tools, and roles.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
import { useState } from 'react';
import type { SubagentEntry } from '@flexcrew/core/types/subagent.js';
import { ChevronDown, Loader2, Wrench } from 'lucide-react';

interface SubagentPanelProps {
  subagents: SubagentEntry[];
}

function phaseBadge(role: SubagentEntry['role']): { bg: string; text: string } {
  switch (role) {
    case 'coding':
      return { bg: 'bg-emerald-500/10 border-emerald-500/20 text-emerald-400', text: 'coding' };
    case 'research':
      return { bg: 'bg-sky-500/10 border-sky-500/20 text-sky-400', text: 'research' };
    case 'review':
      return { bg: 'bg-purple-500/10 border-purple-500/20 text-purple-400', text: 'review' };
    case 'test-runner':
      return { bg: 'bg-amber-500/10 border-amber-500/20 text-amber-400', text: 'test' };
    default:
      return { bg: 'bg-brand/10 border-brand/20 text-brand-light', text: role };
  }
}

export function SubagentPanel({ subagents }: SubagentPanelProps) {
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const active = subagents.filter((s) => s.phase === 'running');
  if (active.length === 0) return null;

  const toggleExpand = (id: string) => {
    setExpandedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="border-b border-white/[0.06] bg-surface-elevated/90 px-6 py-2.5 backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between">
        <p className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wider text-subtle">
          <Loader2 className="h-3 w-3 animate-spin text-brand-light" />
          Active Specialists ({active.length})
        </p>
        <span className="text-2xs text-subtle-dim">Working in parallel</span>
      </div>
      <ul className="flex flex-col gap-1.5">
        {active.map((s) => {
          const badge = phaseBadge(s.role);
          const isExpanded = !!expandedMap[s.id];
          const hasRecent = !!s.recentTools?.length;

          return (
            <li
              key={s.id}
              className="flex flex-col rounded-lg border border-white/[0.04] bg-white/[0.02] text-xs transition hover:bg-white/[0.04]"
            >
              <div
                className={`flex items-center justify-between gap-3 px-3 py-1.5 ${hasRecent ? 'cursor-pointer select-none' : ''}`}
                onClick={() => hasRecent && toggleExpand(s.id)}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-2xs font-medium uppercase tracking-wider ${badge.bg}`}>
                    {badge.text}
                  </span>
                  <span className="truncate text-white/85" title={s.task}>
                    {s.task}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {s.currentTool ? (
                    <div className="flex items-center gap-1.5 rounded-full bg-brand/10 px-2 py-0.5 text-2xs text-brand-light ring-1 ring-brand/20">
                      <Wrench className="h-2.5 w-2.5" />
                      <span className="max-w-[180px] truncate">{s.currentTool}</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 text-2xs text-subtle-dim">
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      <span>thinking...</span>
                    </div>
                  )}

                  {hasRecent && (
                    <button
                      type="button"
                      aria-label="Toggle subagent tool activity details"
                      className="p-0.5 text-subtle hover:text-white"
                    >
                      <ChevronDown className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  )}
                </div>
              </div>

              {isExpanded && hasRecent && (
                <div className="border-t border-white/[0.04] bg-surface-code px-3 py-2 text-2xs">
                  <p className="mb-1 text-subtle-dim font-medium uppercase tracking-wider">Tool activity history:</p>
                  <ul className="flex flex-col gap-1">
                    {s.recentTools!.map((tool, idx) => (
                      <li key={idx} className="flex items-center gap-1.5 text-white/70">
                        <span className="text-brand-light font-mono">↳</span>
                        <span className="font-mono">{tool}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}