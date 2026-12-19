import { ShieldAlert } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { useFlexPilotFlagged } from '../../hooks/useFlexPilotFlagged.js';
import { SettingsCard } from './SettingsCard.js';

/** The record of steps Flex Pilot's safety rules flagged, in Settings. Markup only. */
export function FlexPilotFlaggedPanel() {
  const flagged = useFlexPilotFlagged();
  return (
    <div className="mt-4">
      <SettingsCard icon={ShieldAlert} title="Steps Flex Pilot checked with you"
        description="Each step the safety rules asked you about or refused, and what happened. Kept only on this computer, as text: never a screenshot or what was typed."
        action={<Button variant="outline" size="sm" disabled={!flagged.canClear} onClick={() => void flagged.clear()}>Delete record</Button>}>
        <div className="space-y-2 p-5">
          {flagged.rows.length === 0 && <p className="m-0 text-xs text-muted-foreground">Nothing was flagged yet.</p>}
          <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Flagged steps">
            {flagged.rows.map((row) => (
              <li key={row.key} className="min-w-0 text-xs">
                <p className="m-0 flex min-w-0 gap-2"><span className="shrink-0 text-subtle">{row.when}</span><code className="min-w-0 flex-1 break-all text-white">{row.step}</code></p>
                <p className="m-0 min-w-0 break-words text-muted-foreground">{row.detail}</p>
              </li>
            ))}
          </ul>
          {flagged.message && <p role="status" className="m-0 text-xs text-muted-foreground">{flagged.message}</p>}
        </div>
      </SettingsCard>
    </div>
  );
}
