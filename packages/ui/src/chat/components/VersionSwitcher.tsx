import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';
import { neighborVersion, versionLabel } from '../lib/messageEditing.js';

const arrow = 'inline-flex cursor-pointer items-center rounded-md border-0 bg-transparent p-1 text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-subtle';

interface VersionSwitcherProps {
  branch: NonNullable<ChatMessage['branch']>;
  /** Paused while the agent is working. */
  disabled?: boolean;
  /** Called with the 0-based index of the version to show. */
  onSwitch: (index: number) => void;
}

/** "‹ 2 / 3 ›": move between the versions of an edited message. Arrows disable at either end. */
export function VersionSwitcher({ branch, disabled, onSwitch }: VersionSwitcherProps) {
  const previous = neighborVersion(branch, 'previous');
  const next = neighborVersion(branch, 'next');
  return (
    <div role="group" aria-label="Message versions" className="inline-flex items-center text-2xs text-subtle">
      <button type="button" aria-label="Previous version" disabled={disabled || previous === null} onClick={() => previous !== null && onSwitch(previous)} className={arrow}>
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <span aria-live="polite" className="min-w-9 text-center tabular-nums">{versionLabel(branch)}</span>
      <button type="button" aria-label="Next version" disabled={disabled || next === null} onClick={() => next !== null && onSwitch(next)} className={arrow}>
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
