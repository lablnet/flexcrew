import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { AppDialog } from '@flexcrew/ui';
import type { Controls } from '../../../lib/codeIndexView.js';

/** Rebuild, and delete behind a confirmation: deleting also pauses indexing for the project. */
export function IndexActions({ controls, onRebuild, onDelete }: { controls: Controls; onRebuild: () => void; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" disabled={controls.rebuildDisabled} onClick={onRebuild}>Rebuild index</Button>
      <Button variant="outline" size="sm" disabled={controls.deleteDisabled} onClick={() => setConfirming(true)}>Delete index</Button>
      <AppDialog
        open={confirming} onOpenChange={setConfirming} icon={Trash2} title="Delete this project's index?" size="sm"
        description="Searching by name falls back to ordinary search until you turn indexing on again."
        footer={<><Button variant="outline" onClick={() => setConfirming(false)}>Keep it</Button><Button variant="primary" onClick={() => { setConfirming(false); onDelete(); }}>Delete index</Button></>}
      >
        <p className="m-0 text-sm text-subtle">This removes what was found in this project and pauses indexing for it. Other projects and your files are not touched.</p>
      </AppDialog>
    </div>
  );
}
