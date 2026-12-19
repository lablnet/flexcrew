import { Brain, X } from 'lucide-react';
import { Button } from '@lablnet/ui';
import type { PilotMemoryEntry, PilotMemoryKind } from '@flexcrew/core/services/flexPilot/memory/pilotMemory.js';
import { useFlexPilotMemory } from '../../hooks/useFlexPilotMemory.js';
import { SettingsCard } from './SettingsCard.js';

/** What Flex Pilot remembers of your recent tasks, in Settings. Markup only. */
export function FlexPilotMemoryPanel() {
  const memory = useFlexPilotMemory();
  return (
    <div className="mt-4">
      <SettingsCard icon={Brain} title="What Flex Pilot remembers"
        description="Your recent tasks and the preferences you stated in them, kept only on this computer. Turn memory off above to stop keeping and sending them."
        action={<Button variant="outline" size="sm" disabled={!memory.canClear} onClick={() => void memory.clear()}>Forget all</Button>}>
        <div className="space-y-4 p-5">
          <MemoryList title="Preferences you stated" empty="No preferences yet. Start a task with &quot;remember that…&quot; or &quot;I prefer…&quot;." kind="preferences" entries={memory.preferences} onForget={memory.forget} />
          <MemoryList title="Recent tasks" empty="No tasks remembered yet." kind="tasks" entries={memory.tasks} onForget={memory.forget} />
          {memory.message && <p role="status" className="m-0 text-xs text-muted-foreground">{memory.message}</p>}
        </div>
      </SettingsCard>
    </div>
  );
}

function MemoryList(props: { title: string; empty: string; kind: PilotMemoryKind; entries: readonly PilotMemoryEntry[]; onForget: (kind: PilotMemoryKind, index: number) => void }) {
  return (
    <div className="space-y-1">
      <h4 className="m-0 text-sm font-medium text-white">{props.title}</h4>
      {props.entries.length === 0 && <p className="m-0 text-xs text-muted-foreground">{props.empty}</p>}
      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={props.title}>
        {props.entries.map((entry, index) => (
          <li key={`${entry.at}-${entry.text}`} className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            <span className="min-w-0 flex-1 break-words">{entry.text}</span>
            <button type="button" aria-label={`Forget: ${entry.text}`} onClick={() => props.onForget(props.kind, index)} className="shrink-0 cursor-pointer text-subtle hover:text-white"><X size={12} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
