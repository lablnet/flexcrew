import { useEffect, useRef } from 'react';
import { Sparkles } from 'lucide-react';
import { cn } from '@lablnet/ui';
import type { SkillInfo } from '../../../../shared/types.js';

interface SkillMentionMenuProps {
  skills: SkillInfo[];
  query: string;
  selectedIndex: number;
  onSelect: (skill: SkillInfo) => void;
  onHover: (index: number) => void;
}

export function SkillMentionMenu({
  skills,
  query,
  selectedIndex,
  onSelect,
  onHover,
}: SkillMentionMenuProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.querySelector('[data-selected="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, skills.length]);

  if (skills.length === 0) {
    return (
      <div className="skill-mention-menu absolute bottom-full left-0 right-0 z-20 mb-2 overflow-hidden rounded-xl border border-white/10 bg-surface-elevated shadow-xl ring-1 ring-white/5">
        <p className="px-4 py-3 text-xs text-subtle">
          {query ? `No skills matching "@${query}"` : 'No skills available'}
        </p>
      </div>
    );
  }

  return (
    <div
      ref={listRef}
      className="skill-mention-menu absolute bottom-full left-0 right-0 z-20 mb-2 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-surface-elevated shadow-xl ring-1 ring-white/5"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-white/[0.06] bg-surface-elevated/95 px-3 py-2 backdrop-blur-sm">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3 w-3 text-purple-400" />
          <p className="text-2xs font-semibold uppercase tracking-wider text-subtle">
            Skills
          </p>
        </div>
        <span className="text-2xs text-subtle/70">
          {skills.length} available
        </span>
      </div>
      <ul className="py-1">
        {skills.map((skill, index) => {
          const selected = index === selectedIndex;
          return (
            <li key={skill.name}>
              <button
                type="button"
                data-selected={selected}
                className={cn(
                  'flex w-full items-start gap-3 px-3 py-2.5 text-left transition',
                  selected ? 'bg-purple-500/15' : 'hover:bg-white/[0.04]'
                )}
                onMouseEnter={() => onHover(index)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(skill);
                }}
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-purple-500/20 text-purple-300 ring-1 ring-purple-500/30">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-mono text-sm font-medium text-white">
                      @{skill.name}
                    </span>
                    {skill.source && (
                      <span className="rounded bg-white/[0.06] px-1.5 py-0.5 text-3xs font-medium uppercase tracking-wider text-subtle">
                        {skill.source}
                      </span>
                    )}
                  </span>
                  {skill.accessLabel && skill.accessLabel !== 'Available' && (
                    <span className="mt-1 block text-2xs text-amber-300">{skill.accessLabel}</span>
                  )}
                  {skill.description && (
                    <span className="mt-0.5 block line-clamp-2 text-xs leading-snug text-subtle">
                      {skill.description}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

