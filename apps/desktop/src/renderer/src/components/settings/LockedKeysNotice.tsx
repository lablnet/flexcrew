import { Button } from '@lablnet/ui';
import { LockKeyhole } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { useCredentialRecovery } from '../../hooks/useCredentialRecovery.js';

/**
 * Shown when the saved-keys file cannot be unlocked (it was written by another install), which
 * blocks saving any key. "Start fresh" keeps the old file as a backup and lets keys be saved again.
 */
export function LockedKeysNotice({ snapshot, disabled, onSaved }: { snapshot: SettingsSnapshot; disabled?: boolean; onSaved: (snapshot: SettingsSnapshot) => void }) {
  const recovery = useCredentialRecovery(onSaved);
  if (!snapshot.credentialsLocked) return null;
  return (
    <div role="alert" className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm">
      <p className="m-0 flex items-center gap-2 font-medium text-amber-200"><LockKeyhole className="h-4 w-4 shrink-0" />FlexCrew can’t unlock the keys saved on this computer</p>
      <p className="mt-2 text-xs text-muted-foreground">They were probably saved by another installation of FlexCrew, so no new key can be saved either. Start fresh moves the old file aside as a backup in {snapshot.storagePath}. After that, enter your API keys again, and any saved connector secrets, proxy passwords and machine passwords.</p>
      <Button className="mt-3" variant="outline" disabled={disabled || recovery.busy} onClick={() => void recovery.startFresh()}>
        {recovery.busy ? 'Starting fresh…' : 'Start fresh'}
      </Button>
      {recovery.error && <p role="alert" className="mt-2 text-xs text-rose-300">{recovery.error}</p>}
    </div>
  );
}
